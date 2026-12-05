/** Keep rank checks aligned with public.workflow2_global and the Workflow scope rules. */
export type RoleProfile = {
  role?: string | null;
  employment_level?: string | null;
  department_id?: string | null;
  department_name?: string | null;
  is_active?: boolean | null;
} | null | undefined;

const normalized = (value?: string | null) => (value || '').trim().toLowerCase();

export function isAdmin(profile: RoleProfile): boolean {
  return normalized(profile?.role) === 'admin';
}

export function isGlobalManager(profile: RoleProfile): boolean {
  const role = normalized(profile?.role);
  const level = normalized(profile?.employment_level);
  return role === 'admin' || level === 'manager' || (role === 'manager' && level !== 'leader');
}

export function isDepartmentLeader(profile: RoleProfile): boolean {
  if (isGlobalManager(profile)) return false;
  return normalized(profile?.role) === 'leader' || normalized(profile?.employment_level) === 'leader';
}

export interface TaskClosePermissionOptions {
  isPhasePic?: boolean;
  isCreator?: boolean;
  isParentPic?: boolean;
  isOwnTeamLeader?: boolean;
  isSubPicOnly?: boolean;
}

/**
 * Aligned with dashboard-permissions.md & 20261202080200_work_assignment_permissions.sql:
 * Admin, Global Manager, Creator, Parent Primary PIC, Phase PIC, or Leader of owning team
 * can transition/operate Completed or Canceled statuses. Sub-PIC only CANNOT.
 */
export function canCloseOrCancelTask(
  profile: RoleProfile,
  options?: TaskClosePermissionOptions
): boolean {
  if (isAdmin(profile) || isGlobalManager(profile)) return true;
  if (options?.isCreator || options?.isParentPic || options?.isPhasePic) return true;
  if (options?.isSubPicOnly) return false;
  if (isDepartmentLeader(profile) && options?.isOwnTeamLeader !== false) return true;
  return false;
}

/** True when actor only holds Sub-PIC/Assignee role (can only submit to QA, cannot edit business fields or close). */
export function isSubPicOnlyTask(
  profile: RoleProfile,
  options: {
    isCreator?: boolean;
    isParentPic?: boolean;
    isPhasePic?: boolean;
    isOwnTeamLeader?: boolean;
    isAssignee?: boolean;
  }
): boolean {
  if (isAdmin(profile) || isGlobalManager(profile)) return false;
  if (options.isCreator || options.isParentPic || options.isPhasePic) return false;
  if (isDepartmentLeader(profile) && options.isOwnTeamLeader !== false) return false;
  return Boolean(options.isAssignee);
}

/** Status values restricted to Admin / Manager / Leader (Completed & Canceled variants). */
export function isRestrictedClosingStatus(status?: string | null): boolean {
  const norm = normalized(status).replace(/[\s-]+/g, '_');
  return ['completed', 'complete', 'done', 'canceled', 'cancelled'].includes(norm);
}

/** Aligned with dashboard-permissions.md & dashboard_asset_approver(): ONLY Admin and Leader Design. */
export function isAssetApprover(profile: RoleProfile): boolean {
  return isAdmin(profile) || (isDepartmentLeader(profile) && normalized(profile?.department_name) === 'design');
}

export function canSubmitAssetRequest(profile: RoleProfile): boolean {
  return Boolean(profile && profile.is_active !== false);
}

export function isPersonLeader(person: { role?: string | null; employment_level?: string | null } | null | undefined): boolean {
  if (!person) return false;
  const r = normalized(person.role);
  const l = normalized(person.employment_level);
  return r === 'leader' || l === 'leader';
}

export function canViewTeamManagement(profile: RoleProfile): boolean {
  return isGlobalManager(profile) || isDepartmentLeader(profile);
}

export function canViewPersonInTeam(
  profile: RoleProfile,
  person: { id: string | number; department_id?: string | null; role?: string | null; employment_level?: string | null }
): boolean {
  if (isGlobalManager(profile)) return true;
  // Theo brief Dashboard (1) Slide 1: Phần member mở view hết cho các staff
  if (normalized(profile?.role) === 'member') return true;
  // Leader có thể thấy thành viên cùng phòng ban HOẶC các Leader đồng cấp trên toàn hệ thống
  if (isDepartmentLeader(profile) && isPersonLeader(person)) return true;
  return Boolean(profile?.department_id && person.department_id === profile.department_id);
}

export interface MentionablePerson {
  id: string | number;
  name: string;
  avatar_url?: string | null;
  role?: string | null;
  employment_level?: string | null;
  department_id?: string | number | null;
  departments?: { name?: string; id?: string | number } | null;
  department?: { name?: string; id?: string | number } | null;
}

export type MentionActorProfile = {
  id?: string | number | null;
  role?: string | null;
  employment_level?: string | null;
  department_id?: string | null;
  department_name?: string | null;
} | null | undefined;

/**
 * Filter who can be tagged in comment @mentions:
 * 1. Staff: Can tag members of the same department, or collaborators sharing the subtask/task/project.
 * 2. Leader: Like staff, PLUS can tag Leaders and Managers across other departments.
 * 3. Global Manager / Admin: Can tag anyone across all departments.
 * 4. Self: Can always tag oneself.
 */
export function canMentionPerson(
  actor: MentionActorProfile,
  target: MentionablePerson,
  collaboratorIds?: Iterable<string | number>
): boolean {

  if (!actor || !target) return false;

  // Always allow tagging oneself
  if (actor.id !== undefined && target.id !== undefined && String(actor.id) === String(target.id)) {
    return true;
  }

  // Global Admin / Global Manager can tag anyone
  if (isAdmin(actor) || isGlobalManager(actor)) {
    return true;
  }

  // Same department members can always tag each other
  const actorDeptId = actor.department_id ? String(actor.department_id) : null;
  const targetDeptId = (target.department_id || target.departments?.id || target.department?.id)
    ? String(target.department_id || target.departments?.id || target.department?.id)
    : null;

  if (actorDeptId && targetDeptId && actorDeptId === targetDeptId) {
    return true;
  }

  // Check department name fallback if IDs are missing
  const actorDeptName = normalized(actor.department_name);
  const targetDeptName = normalized(target.departments?.name || target.department?.name);
  if (actorDeptName && targetDeptName && actorDeptName === targetDeptName) {
    return true;
  }

  // Subtask/task/project collaborator can be tagged
  if (collaboratorIds) {
    const targetIdStr = String(target.id);
    for (const cid of collaboratorIds) {
      if (String(cid) === targetIdStr) return true;
    }
  }

  // Department Leader can tag Leaders and Managers across other departments
  if (isDepartmentLeader(actor)) {
    const roleLower = normalized(target.role);
    const levelLower = normalized(target.employment_level);
    const isLeaderOrManager =
      ['admin', 'manager', 'leader'].includes(roleLower) ||
      ['admin', 'manager', 'leader'].includes(levelLower);
    if (isLeaderOrManager) {
      return true;
    }
  }

  return false;
}

