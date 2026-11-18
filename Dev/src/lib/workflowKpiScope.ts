export type WorkflowKpiScopeRole = 'full' | 'leader' | 'phase_pic' | 'personal';

export interface WorkflowKpiScopeTask {
  id: string;
  assignee_id?: string | number | null;
  created_by?: string | number | null;
  workflow_phase_id?: string | null;
  department_id?: string | null;
  custom_fields?: { assignee_ids?: Array<string | number> } | null;
  checklist_items?: Array<Record<string, any>> | null;
}

export interface WorkflowKpiScopeInput<T extends WorkflowKpiScopeTask> {
  tasks: T[];
  actorId: string | null;
  isFullAccess: boolean;
  isLeader: boolean;
  resolvedDeptId: string | null;
  entityDepartmentId?: string | null;
  teamMemberIds: Set<string>;
  phases: Array<{ id: string; members?: Array<{ id: string | number; role?: string | null }> }>;
}

export function isActorAssignedToTask(t: WorkflowKpiScopeTask, actorId: string | null): boolean {
  if (!actorId) return false;
  if (t.assignee_id != null && String(t.assignee_id) === actorId) return true;
  const coIds = (t.custom_fields?.assignee_ids || []).map(String);
  if (coIds.includes(actorId)) return true;
  if (t.created_by != null && String(t.created_by) === actorId) return true;
  if ((t.checklist_items || []).some((ci) => String(ci.created_by) === actorId || String(ci.assignee_id) === actorId)) {
    return true;
  }
  return false;
}

export function selectKpiTasksForActor<T extends WorkflowKpiScopeTask>({
  tasks,
  actorId,
  isFullAccess,
  isLeader,
  resolvedDeptId,
  entityDepartmentId,
  teamMemberIds,
  phases,
}: WorkflowKpiScopeInput<T>): { scopeRole: WorkflowKpiScopeRole; tasks: T[] } {
  if (isFullAccess) {
    return { scopeRole: 'full', tasks };
  }

  if (isLeader) {
    if (!resolvedDeptId || teamMemberIds.size === 0) {
      return { scopeRole: 'leader', tasks };
    }
    const leaderPhaseIds = new Set(
      phases
        .filter((ph) => actorId && (ph.members || []).some((m) => String(m.id) === actorId))
        .map((ph) => ph.id)
    );
    const scoped = tasks.filter((t) => {
      if (isActorAssignedToTask(t, actorId)) return true;
      if (t.workflow_phase_id && leaderPhaseIds.has(t.workflow_phase_id)) return true;
      if (t.department_id && String(t.department_id) === resolvedDeptId) return true;
      if (t.assignee_id != null && teamMemberIds.has(String(t.assignee_id))) return true;
      if ((t.custom_fields?.assignee_ids || []).some((id) => teamMemberIds.has(String(id)))) return true;
      if (t.assignee_id == null && entityDepartmentId === resolvedDeptId) return true;
      return false;
    });
    return { scopeRole: 'leader', tasks: scoped };
  }

  const picPhaseIds = new Set(
    phases
      .filter((ph) => actorId && (ph.members || []).some((m) => String(m.id) === actorId && m.role === 'pic'))
      .map((ph) => ph.id)
  );

  if (picPhaseIds.size > 0) {
    const scoped = tasks.filter(
      (t) => isActorAssignedToTask(t, actorId) || Boolean(t.workflow_phase_id && picPhaseIds.has(t.workflow_phase_id))
    );
    return { scopeRole: 'phase_pic', tasks: scoped };
  }

  const personal = tasks.filter((t) => isActorAssignedToTask(t, actorId));
  return { scopeRole: 'personal', tasks: personal };
}
