import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../services/supabase';
import { useAuthStore } from '../store/authStore';
import { useWorkspaceDirectory } from './useWorkspaceData';
import type {
  ActivityLogRecord,
  ActivityLookupContext,
  ResolvedEntityInfo,
} from '../lib/activityDetailFormatter';

interface EntityTarget {
  entity_type?: string | null;
  entity_id?: string | null;
  parent_kind?: string | null;
  parent_id?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/**
 * Lightweight batch lookup resolving entity titles, parents, current status/due_date/priority,
 * and recent activity_log diffs for visible Notification & Activity History rows.
 * Only queries when `enabled` is true; clears automatically on actor/scope change.
 */
export function useActivityContextLookup(
  targets: EntityTarget[],
  options: {
    enabled?: boolean;
    includeActivityLogs?: boolean;
    extraUsers?: Array<{ id: number | string; name: string }>;
  } = {},
): ActivityLookupContext {
  const { enabled = true, includeActivityLogs = false, extraUsers } = options;
  const profile = useAuthStore((s) => s.profile);
  const scopeRevision = useAuthStore((s) => s.scopeRevision);
  const scopeKey = `${profile?.id ?? ''}:${scopeRevision}`;
  const directory = useWorkspaceDirectory(enabled && !extraUsers?.length);

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string;
    entities: Map<string, ResolvedEntityInfo>;
    activityByEntity: Map<string, ActivityLogRecord[]>;
  }>(() => ({
    scopeKey: '',
    entities: new Map(),
    activityByEntity: new Map(),
  }));

  const targetSignature = useMemo(() => {
    if (!enabled || targets.length === 0) return '';
    const ids = new Set<string>();
    for (const t of targets) {
      if (isUuid(t.entity_id)) ids.add(`${t.entity_type || ''}:${t.entity_id}`);
      if (isUuid(t.parent_id)) ids.add(`${t.parent_kind || ''}:${t.parent_id}`);
    }
    return Array.from(ids).sort().join('|');
  }, [enabled, targets]);

  useEffect(() => {
    if (!enabled || !targetSignature) return;
    let cancelled = false;

    const projectIds = new Set<string>();
    const campaignIds = new Set<string>();
    const taskIds = new Set<string>();
    const projectSubtaskIds = new Set<string>();
    const campaignSubtaskIds = new Set<string>();
    const allActivityEntityIds = new Set<string>();

    for (const t of targets) {
      if (isUuid(t.entity_id)) {
        allActivityEntityIds.add(t.entity_id);
        if (t.entity_type === 'project') projectIds.add(t.entity_id);
        else if (t.entity_type === 'campaign') campaignIds.add(t.entity_id);
        else if (t.entity_type === 'task') taskIds.add(t.entity_id);
        else if (t.entity_type === 'project_subtask') projectSubtaskIds.add(t.entity_id);
        else if (t.entity_type === 'campaign_subtask') campaignSubtaskIds.add(t.entity_id);
      }
      if (isUuid(t.parent_id)) {
        if (t.parent_kind === 'project') projectIds.add(t.parent_id);
        else if (t.parent_kind === 'campaign') campaignIds.add(t.parent_id);
      }
    }

    const load = async () => {
      const entityMap = new Map<string, ResolvedEntityInfo>();
      const activityMap = new Map<string, ActivityLogRecord[]>();

      const extraParentProjects = new Set<string>();
      const extraParentCampaigns = new Set<string>();

      const queries: Promise<void>[] = [];

      if (taskIds.size > 0) {
        queries.push(
          Promise.resolve(
            supabase
              .from('tasks')
              .select('id, task_ref, title, status, workflow_status, priority, due_date, start_date, assignee_id, project_id, campaign_id')
              .in('id', Array.from(taskIds)),
          ).then(({ data }) => {
            for (const row of (data || []) as any[]) {
              if (isUuid(row.project_id)) extraParentProjects.add(row.project_id);
              if (isUuid(row.campaign_id)) extraParentCampaigns.add(row.campaign_id);
              entityMap.set(row.id, {
                id: row.id,
                kind: 'task',
                title: row.title || '',
                ref: row.task_ref || null,
                status: row.status,
                workflow_status: row.workflow_status,
                priority: row.priority,
                due_date: row.due_date,
                start_date: row.start_date,
                assignee_id: row.assignee_id,
                parent_kind: row.campaign_id ? 'campaign' : row.project_id ? 'project' : null,
                parent_id: row.campaign_id || row.project_id || null,
              });
            }
          }),
        );
      }

      if (projectSubtaskIds.size > 0) {
        queries.push(
          Promise.resolve(
            supabase
              .from('project_subtasks')
              .select('id, title, status, workflow_status, priority, due_date, start_date, assignee_id, project_id')
              .in('id', Array.from(projectSubtaskIds)),
          ).then(({ data }) => {
            for (const row of (data || []) as any[]) {
              if (isUuid(row.project_id)) extraParentProjects.add(row.project_id);
              entityMap.set(row.id, {
                id: row.id,
                kind: 'project_subtask',
                title: row.title || '',
                status: row.status,
                workflow_status: row.workflow_status,
                priority: row.priority,
                due_date: row.due_date,
                start_date: row.start_date,
                assignee_id: row.assignee_id,
                parent_kind: row.project_id ? 'project' : null,
                parent_id: row.project_id || null,
              });
            }
          }),
        );
      }

      if (campaignSubtaskIds.size > 0) {
        queries.push(
          Promise.resolve(
            supabase
              .from('campaign_subtasks')
              .select('id, title, status, workflow_status, priority, due_date, start_date, assignee_id, campaign_id')
              .in('id', Array.from(campaignSubtaskIds)),
          ).then(({ data }) => {
            for (const row of (data || []) as any[]) {
              if (isUuid(row.campaign_id)) extraParentCampaigns.add(row.campaign_id);
              entityMap.set(row.id, {
                id: row.id,
                kind: 'campaign_subtask',
                title: row.title || '',
                status: row.status,
                workflow_status: row.workflow_status,
                priority: row.priority,
                due_date: row.due_date,
                start_date: row.start_date,
                assignee_id: row.assignee_id,
                parent_kind: row.campaign_id ? 'campaign' : null,
                parent_id: row.campaign_id || null,
              });
            }
          }),
        );
      }

      if (includeActivityLogs && allActivityEntityIds.size > 0) {
        queries.push(
          Promise.resolve(
            supabase
              .from('activity_log')
              .select('id, user_id, action, entity_type, entity_id, old_value, new_value, metadata, created_at')
              .in('entity_id', Array.from(allActivityEntityIds).slice(0, 40))
              .order('created_at', { ascending: false })
              .limit(100),
          ).then(({ data }) => {
            for (const row of (data || []) as ActivityLogRecord[]) {
              const list = activityMap.get(row.entity_id);
              if (list) list.push(row);
              else activityMap.set(row.entity_id, [row]);
            }
          }),
        );
      }

      await Promise.allSettled(queries);
      if (cancelled) return;

      for (const pid of extraParentProjects) projectIds.add(pid);
      for (const cid of extraParentCampaigns) campaignIds.add(cid);

      const parentQueries: Promise<void>[] = [];
      if (projectIds.size > 0) {
        parentQueries.push(
          Promise.resolve(
            supabase
              .from('projects')
              .select('id, name, status, priority, due_date, start_date, created_by')
              .in('id', Array.from(projectIds)),
          ).then(({ data }) => {
            for (const row of (data || []) as any[]) {
              entityMap.set(row.id, {
                id: row.id,
                kind: 'project',
                title: row.name || '',
                status: row.status,
                priority: row.priority,
                due_date: row.due_date,
                start_date: row.start_date,
                assignee_id: row.created_by,
              });
            }
          }),
        );
      }

      if (campaignIds.size > 0) {
        parentQueries.push(
          Promise.resolve(
            supabase
              .from('campaigns')
              .select('id, name, status, end_date, start_date, lead_id')
              .in('id', Array.from(campaignIds)),
          ).then(({ data }) => {
            for (const row of (data || []) as any[]) {
              entityMap.set(row.id, {
                id: row.id,
                kind: 'campaign',
                title: row.name || '',
                status: row.status,
                due_date: row.end_date,
                start_date: row.start_date,
                assignee_id: row.lead_id,
              });
            }
          }),
        );
      }

      await Promise.allSettled(parentQueries);
      if (cancelled) return;

      // Populate parent_title on child entities
      for (const info of entityMap.values()) {
        if (info.parent_id && !info.parent_title) {
          info.parent_title = entityMap.get(info.parent_id)?.title || null;
        }
      }

      setSnapshot({
        scopeKey,
        entities: entityMap,
        activityByEntity: activityMap,
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, includeActivityLogs, scopeKey, targetSignature]);

  const users = useMemo(() => {
    const map = new Map<string, string>();
    const list = extraUsers?.length ? extraUsers : directory.data?.users || [];
    for (const u of list) {
      map.set(String(u.id), u.name);
    }
    return map;
  }, [extraUsers, directory.data?.users]);

  return useMemo(
    () => ({
      users,
      entities: snapshot.scopeKey === scopeKey ? snapshot.entities : new Map(),
      activityByEntity: snapshot.scopeKey === scopeKey ? snapshot.activityByEntity : new Map(),
    }),
    [users, snapshot, scopeKey],
  );
}
