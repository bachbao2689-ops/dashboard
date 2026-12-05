import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase';
import { readAll } from '../services/workspaceTasks';
import { useAuthStore } from '../store/authStore';
import { useWorkspaceRealtime } from './useWorkspaceRealtime';
import toast from 'react-hot-toast';
import {useTasks} from './useTasks';
import {taskKey} from '../lib/taskTracking';
import {isGlobalManager} from '../lib/roleScope';

type Snapshot = { key: string; data: any; subtasks: any[]; subtaskChecklistCounts: Record<string, { total: number; done: number }>; comments: any[]; people: any[]; members: any[]; canManage: boolean; canAddSubtask: boolean };
const sources = ['projects', 'campaigns', 'project_subtasks', 'campaign_subtasks', 'project_comments', 'activity_log', 'project_members', 'campaign_members'];

export function useProjectCampaignDetails(kind: 'project' | 'campaign', id: string) {
  const tracked = useTasks();
  const profile = useAuthStore(s => s.profile);
  const key = `${profile?.id}:${profile?.role}:${profile?.employment_level}:${profile?.department_id}:${kind}:${id}`;
  const current = useRef(key);
  const request = useRef(0), lock = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [errorState, setError] = useState({key, message:''});
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (current.current !== key) return;
    const token = ++request.current;
    if (!profile?.id) return;
    try {
      const parent = kind === 'project'
        ? supabase.from('projects').select('*, creator:created_by(name,avatar_url), department:department_id(name)').eq('id', id).single()
        : supabase.from('campaigns').select('*, lead:lead_id(name,avatar_url), creator:created_by(name,avatar_url), department:department_id(name)').eq('id', id).single();
      const comments = kind === 'project'
        ? supabase.from('project_comments').select('*, author:author_id(name,avatar_url)').eq('project_id', id)
        : supabase.from('activity_log').select('id,user_id,metadata,new_value,created_at,author:user_id(name,avatar_url)').eq('entity_type', 'campaign').eq('entity_id', id).eq('action', 'comment');
      const [p, rows, thread, people, memberRows, permission, subtaskPerm] = await Promise.all([
        parent,
        readAll(supabase.from(`${kind}_subtasks`).select('*, assignee:assignee_id(name,avatar_url)').eq(`${kind}_id`, id).order('created_at').order('id')),
        readAll(comments.order('created_at').order('id')),
        readAll(supabase.from('users').select('id,name').eq('is_active', true).order('name').order('id')),
        readAll(supabase.from(`${kind}_members`).select('user_id, workflow_role, user:user_id(id,name,avatar_url)').eq(`${kind}_id`, id)),
        supabase.rpc('workflow_root', { k: kind, e: id }),
        supabase.rpc('workflow_subtask_create_allowed', { k: kind, e: id })
      ]);
      if (p.error) throw p.error;
      if (!p.data) throw new Error('Project/Campaign không tồn tại hoặc bạn không có quyền truy cập.');
      if (permission.error) throw permission.error;
      if (token !== request.current || current.current !== key) return;
      const canManage = Boolean(
        permission.data === true ||
        isGlobalManager(profile) ||
        (profile?.id && (
          p.data.created_by === profile.id ||
          p.data.owner_id === profile.id ||
          p.data.primary_owner_id === profile.id ||
          (kind === 'campaign' && p.data.lead_id === profile.id)
        ))
      );
      const canAddSubtask = Boolean(canManage || (!subtaskPerm.error && subtaskPerm.data === true));
      const visibleSubtasks = ['deleted', 'archived'].includes((p.data.status || '').toLowerCase()) ? rows : rows.filter(row => !['deleted','archived'].includes(row.status));
      const subtaskChecklistCounts: Record<string, { total: number; done: number }> = {};
      const visibleIds = visibleSubtasks.map(r => String(r.id)).filter(Boolean);
      if (visibleIds.length > 0) {
        const detailRows = await readAll(
          supabase
            .from('activity_log')
            .select('entity_id, metadata, created_at')
            .eq('entity_type', `${kind}_subtask`)
            .eq('action', 'details_updated')
            .in('entity_id', visibleIds)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
        );
        if (token !== request.current || current.current !== key) return;
        const mergedMeta: Record<string, any> = {};
        (detailRows || []).forEach((row: any) => {
          mergedMeta[row.entity_id] = { ...(row.metadata || {}), ...(mergedMeta[row.entity_id] || {}) };
        });
        Object.entries(mergedMeta).forEach(([entityId, meta]) => {
          const items = Array.isArray(meta?.checklist_items) ? meta.checklist_items : [];
          if (items.length > 0) {
            subtaskChecklistCounts[entityId] = {
              total: items.length,
              done: items.filter((i: any) => i?.completed).length,
            };
          }
        });
      }
      setSnapshot({
        key,
        data: p.data,
        subtasks: visibleSubtasks,
        subtaskChecklistCounts,
        people,
        members: memberRows || [],
        canManage,
        canAddSubtask,
        comments: thread.map(c => ({...c, user_id:kind === 'project' ? c.author_id : c.user_id, body:kind === 'project' ? c.body : c.metadata?.body || ''})),
      });
      setError({key, message:''});
    } catch (failure: any) {
      if (token === request.current && current.current === key) {
        setSnapshot(null); setError({key, message:failure.message || 'Không tải được Project/Campaign.'});
      }
    }
  }, [key, kind, id, profile?.id]);

  useEffect(() => {
    current.current = key; void refresh();
    return () => { current.current = ''; };
  }, [key, refresh]);
  useWorkspaceRealtime(sources, refresh, profile?.id);

  const mutate = async (operation: () => PromiseLike<any>, success: string) => {
    if (lock.current || !profile?.id || !snapshot || snapshot.key !== key) return false;
    lock.current = true; setBusy(true);
    try {
      const {data, error: failure} = await operation();
      if (failure) throw failure;
      if (!data) throw new Error('Không có quyền lưu thay đổi này.');
      window.dispatchEvent(new Event('workspace:changed'));
      if (current.current !== key) return false;
      toast.success(success); await refresh(); return true;
    } catch (failure: any) {
      if (current.current === key) { setError({key, message:failure.message || 'Không thể lưu thay đổi.'}); toast.error(failure.message || 'Không thể lưu thay đổi.'); }
      return false;
    } finally { lock.current = false; setBusy(false); }
  };
  const visible = snapshot?.key === key ? snapshot : null;
  const error = errorState.key === key ? errorState.message : "";
  const byKey = new Map(tracked.tasks.map(task => [task.id, task]));
  const subtasks = (visible?.subtasks || []).map(row => {
    const task = byKey.get(taskKey(`${kind}_subtask`, row.id));
    return task ? {...row, status: task.status, quantity: task.quantity, subtask_total_quantity: task.subtask_total_quantity} : row;
  });
  return { profile, data:visible?.data, subtasks, subtaskChecklistCounts:visible?.subtaskChecklistCounts || {}, comments:visible?.comments || [], people:visible?.people || [], members:visible?.members || [], canManage:visible?.canManage || false, canAddSubtask:visible?.canAddSubtask || false, loading:!visible && !error, error, busy, refresh, mutate };
}
