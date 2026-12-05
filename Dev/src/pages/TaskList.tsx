import { useRecentItemsStore } from '../store/recentItemsStore';
import {useWorkspaceData} from '../hooks/useWorkspaceData';
import {taskOverdue,taskDueWithin,taskDone,taskOpen,taskKey} from '../lib/taskTracking';
import {completedTaskDateMatch,visibleTaskSelection} from '../lib/taskListFilters';
import {calendarDay} from '../lib/profileCalendar';
import {useTrackingAvailability} from '../hooks/useTrackingAvailability';
import {useTaskListActions} from '../hooks/useTaskListActions';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDeleteModal } from '../components/common/ConfirmDeleteModal';
import { captureAnchorRect, type AnchorRectSnapshot } from '../lib/anchoredPopoverPosition';
import { TaskListToolbar } from '../components/features/tasks/list/TaskListToolbar';
import { TaskListLayout } from '../components/features/tasks/list/TaskListLayout';
import { TaskListCollection } from '../components/features/tasks/list/TaskListCollection';
import { TaskListBulkActions } from '../components/features/tasks/list/TaskListBulkActions';
import { mapStatus, mapPriority } from '../components/features/tasks/list/taskListPresentation';
import '../components/features/tasks/list/TaskList.css';
import { useTasks } from '../hooks/useTasks';
import { TaskModal } from '../components/features/tasks/TaskModal';
import { TaskDetailPanel } from '../components/features/tasks/TaskDetailPanel';
import { SubtaskDetailPanel } from '../components/features/projects/SubtaskDetailPanel';
import { ProjectCampaignDetailPanel } from '../components/features/projects/ProjectCampaignDetailPanel';
import { checkDateMatch } from '../components/features/projects/CampaignPanel';
import type { FilterPerson } from '../components/common/filters';
import { useAuthStore } from '../store/authStore';
import { isGlobalManager, isAdmin, isDepartmentLeader, canCloseOrCancelTask, isRestrictedClosingStatus } from '../lib/roleScope';
import { useRememberedState } from '../hooks/useRememberedState';
import { useSmartDrawerOutsideClose } from '../hooks/useSmartDrawerOutsideClose';
import { useTranslation } from '../i18n/translations';
import { updateTrackedTask } from '../services/workspaceTasks';
import { supabase } from '../services/supabase';
import toast from 'react-hot-toast';

export const TaskList: React.FC = () => {
  const { lang, t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useRememberedState('tasks.search', searchParams.get('search') || '');

  const profileId = useAuthStore(state => state.profile?.id);
  const profile = useAuthStore(state => state.profile);
  const isManager = isGlobalManager(profile) || isAdmin(profile);
  const isLeader = isDepartmentLeader(profile);
  const isStaff = !isManager && !isLeader;
  const roleStr = (profile?.role || '').toLowerCase();
  const levelStr = (profile?.employment_level || '').toLowerCase();
  const canCreateTask = isManager || isLeader || ['admin', 'manager', 'leader'].includes(roleStr) || ['admin', 'manager', 'leader'].includes(levelStr);

  // Modular filter states matching Projects.tsx
  const [statusFilter, setStatusFilter] = useRememberedState<string>('tasks.status', searchParams.get('status') || 'open');
  const [assigneeFilter, setAssigneeFilter] = useRememberedState<string>('tasks.assignee', searchParams.get('assignee') || 'all');
  const [calendarFilter, setCalendarFilter] = useRememberedState<string>('tasks.calendar', 'all');
  const [customStartDate, setCustomStartDate] = useRememberedState<string>('tasks.startDate', '');
  const [customEndDate, setCustomEndDate] = useRememberedState<string>('tasks.endDate', '');
  const [priorityFilter, setPriorityFilter] = useRememberedState<string>('tasks.priority', searchParams.get('priority') || 'all');
  const [groupBy, setGroupBy] = useRememberedState<string>('tasks.groupBy', 'none');
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [commentsFocusToken, setCommentsFocusToken] = useState(0);
  const [parentDrawer, setParentDrawer] = useState<{ kind: 'project' | 'campaign'; id: string; name?: string } | null>(null);
  const lastUrlTaskIdRef = useRef<string | null>(searchParams.get('task'));
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [bulkDeleteAnchor, setBulkDeleteAnchor] = useState<{ el: HTMLElement | null; rect: AnchorRectSnapshot | null } | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<any>(null);

  const { tasks, loading, error, refetch } = useTasks();
  const [collapsedGroups, setCollapsedGroups] = useRememberedState<string[]>('tasks.collapsedGroups', []);
  const toggleGroup = (group: string) => setCollapsedGroups(prev => prev.includes(group) ? prev.filter(g => g !== group) : [...prev, group]);

  const {users:people, departments = []}=useWorkspaceData();
  const rawDeptId = profile?.department_id ? String(profile.department_id) : null;
  const resolvedDeptId = useMemo(() => {
    if (rawDeptId) return rawDeptId;
    if (profile?.department_name && departments.length) {
      const match = departments.find(d => d.name.trim().toLowerCase() === profile.department_name?.trim().toLowerCase());
      if (match?.id) return String(match.id);
    }
    return null;
  }, [rawDeptId, profile?.department_name, departments]);

  const [departmentFilter, setDepartmentFilter] = useRememberedState<string>('tasks.departmentFilter.v2', searchParams.get('department_id') || '');

  const availableDepartments = useMemo(() => {
    const ids=new Set([resolvedDeptId,...tasks.map(t=>t.department_id)]);
    return departments.filter(d=>isManager||ids.has(String(d.id)));
  }, [departments,isManager,resolvedDeptId,tasks]);

  // Merge people with any task assignees not yet in people, scoped by rank
  const allPeople = useMemo<FilterPerson[]>(() => {
    if (isStaff) {
      if (!profile) return [];
      return [{
        id: String(profile.id),
        name: profile.name || 'Me',
        avatar_url: profile.avatar_url,
        department_name: profile.department_name,
      }];
    }

    if (isLeader) {
      const targetDeptId = resolvedDeptId;
      const targetDeptName = profile?.department_name?.trim().toLowerCase();
      const list: FilterPerson[] = people.filter(p => {
        if (String(p.id) === String(profileId)) return true;

        const pDept = String((p as any).department_id || '');
        const pDeptName = ((p as any).department_name || '').trim().toLowerCase();
        return (targetDeptId && pDept === String(targetDeptId)) || (targetDeptName && pDeptName === targetDeptName) || tasks.some(t=>String(t.assignee_id)===String(p.id));
      });
      if (profile && !list.some(p => String(p.id) === String(profileId))) {
        list.push({ id: String(profile.id), name: profile.name || 'Leader', avatar_url: profile.avatar_url, department_name: profile.department_name });
      }
      return list;
    }

    const list = [...people];
    tasks.forEach(t => {
      if (t.assignee_id && t.assignee?.name) {
        if (!list.some(p => String(p.id) === String(t.assignee_id))) {
          list.push({
            id: t.assignee_id,
            name: t.assignee.name,
            avatar_url: t.assignee.avatar_url
          });
        }
      }
    });
    return list;
  }, [people, tasks, isStaff, isLeader, profile, profileId, resolvedDeptId]);

  // Click outside to close dropdowns
  const toolbarContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-filter-popover]')) return;
      if (toolbarContainerRef.current && !toolbarContainerRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    if (activeDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [activeDropdown]);

  const handleNewTask = () => {
    setSelectedTask(null);
    setParentDrawer(null);
    setIsModalOpen(true);
  };

  const closeTaskAndClearParam = () => {
    setParentDrawer(null);
    setSelectedTask(null);
    lastUrlTaskIdRef.current = null;
    const query = new URLSearchParams(searchParams);
    query.delete('task');
    setSearchParams(query, { replace: true });
  };

  const openTaskInPlaceFromParent = (nextTask: any) => {
    setParentDrawer(null);
    setSelectedTask(nextTask);
    const nextTaskId = String(nextTask.id);
    lastUrlTaskIdRef.current = nextTaskId;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('task', nextTaskId);
    setSearchParams(nextParams, { replace: true });
  };

  const detailDrawerOpen = Boolean(parentDrawer || selectedTask);
  const detailDrawerRef = useRef<HTMLDivElement>(null);
  const [drawerResizing, setDrawerResizing] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('task_detail_panel_width') || localStorage.getItem('project_detail_panel_width'));
      return saved >= 420 && saved <= 960 ? saved : 540;
    } catch {
      return 540;
    }
  });

  useEffect(() => {
    if (!drawerResizing) return;
    const handleMove = (e: MouseEvent) => {
      const next = Math.max(420, Math.min(window.innerWidth - 64, window.innerWidth - e.clientX));
      setDrawerWidth(next);
      try { localStorage.setItem('task_detail_panel_width', String(Math.round(next))); } catch {}
    };
    const handleUp = () => setDrawerResizing(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [drawerResizing]);

  useSmartDrawerOutsideClose({
    isOpen: detailDrawerOpen,
    disabled: drawerResizing,
    drawerRef: detailDrawerRef,
    onClose: closeTaskAndClearParam,
  });

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      handleNewTask();
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("action");
      setSearchParams(nextParams, { replace: true });
    }
    if (searchParams.has("search")) {
      setSearchTerm(searchParams.get('search') || '');
    }
    if (searchParams.has('status')) setStatusFilter(searchParams.get('status') || 'open');
    if (searchParams.has('priority')) {
      setPriorityFilter(searchParams.get('priority') || 'all');
    }
    if (searchParams.has('assignee')) {
      setAssigneeFilter(searchParams.get('assignee') || 'all');
    }
  }, [searchParams]);

  useEffect(() => {
    const taskId = searchParams.get('task');
    if (taskId !== lastUrlTaskIdRef.current) {
      lastUrlTaskIdRef.current = taskId;
      setParentDrawer(null);
      if (!taskId) {
        setSelectedTask(null);
      }
    }
    if (taskId && tasks.length) {
      const task = tasks.find(item => item.id === taskId);
      if (task) {
        setSelectedTask(task);
        if (searchParams.get('focus') === 'comments') {
          setCommentsFocusToken(n => n + 1);
        }
        useRecentItemsStore.getState().addItem({
          id: String(task.id),
          title: task.title,
          kind: (task as any).parent_task_id ? "subtask" : "task",
          path: `/tasks?task=${task.id}`,
        });
      }
    }
  }, [searchParams, tasks]);

  const trackingAvailable = useTrackingAvailability();
  const [picPhaseIds, setPicPhaseIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!profileId || canCloseOrCancelTask(profile)) return;
    let active = true;
    void supabase
      .from('workflow_phase_members')
      .select('phase_id')
      .eq('user_id', profileId)
      .eq('role', 'pic')
      .then(({ data }) => {
        if (active) setPicPhaseIds(new Set((data || []).map((row: any) => String(row.phase_id))));
      });
    return () => { active = false; };
  }, [profileId, profile]);
  const actions=useTaskListActions(tasks,profileId,refetch);
  const {deletingIds}=actions;
  const handleBulkComplete=async()=>{if(await actions.complete(visibleSelectedTasks))setSelectedTasks([]);};
  useEffect(()=>{setSelectedTask((current:any)=>current?tasks.find(t=>t.id===current.id)||current:null);},[tasks]);
  const toggleSelectTask = (id: string) => {
    if (selectedTasks.includes(id)) {
      setSelectedTasks(selectedTasks.filter(taskId => taskId !== id));
    } else {
      setSelectedTasks([...selectedTasks, id]);
    }
  };

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
    statusFilter !== 'open' ||
    assigneeFilter !== 'all' ||
    Boolean(departmentFilter) ||
    calendarFilter !== 'all' ||
    customStartDate ||
    customEndDate ||
    priorityFilter !== 'all' ||
    ['scope','start','end','department','department_id','project_id','campaign_id'].some(key => searchParams.has(key))
  );

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('open');
    setAssigneeFilter('all');
    setDepartmentFilter('');
    setCalendarFilter('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setPriorityFilter('all');
    setActiveDropdown(null);
    const query = new URLSearchParams(searchParams);
    ['search','status','priority','assignee','scope','start','end','department','department_id','project_id','campaign_id'].forEach(key => query.delete(key));
    setSearchParams(query, {replace:true});
  };

  const shortcutScope = searchParams.get('scope');
  const startParam = searchParams.get('start');
  const endParam = searchParams.get('end');
  const departmentParam = searchParams.get('department');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const inSevenDays = new Date(today); inSevenDays.setDate(today.getDate() + 7);

  const handleBulkDelete=async()=>{setIsBulkDeleteModalOpen(false);setBulkDeleteAnchor(null);const removed=await actions.remove(visibleSelectedTasks);setSelectedTasks(current=>current.filter(id=>!removed.includes(id)));if(selectedTask&&removed.includes(String(selectedTask.id)))closeTaskAndClearParam();};
  const handleSingleDelete=async()=>{if(!taskToDelete)return;const key=taskToDelete.id;setTaskToDelete(null);const removed=await actions.remove([key]);if(selectedTask&&removed.includes(String(selectedTask.id)))closeTaskAndClearParam();};

  const handleTaskStatusChange = async (task: any, nextStatus: string) => {
    const isPhasePic = Boolean(task?.workflow_phase_id && picPhaseIds.has(String(task.workflow_phase_id)));
    const isCreator = Boolean(profileId && task?.created_by != null && String(task.created_by) === String(profileId));
    if (!canCloseOrCancelTask(profile, { isPhasePic, isCreator }) && (isRestrictedClosingStatus(nextStatus) || isRestrictedClosingStatus(task?.status) || isRestrictedClosingStatus(task?.workflow_status))) {
      toast.error(lang === 'en' ? 'Only Admin, Manager, Leader, Creator, Primary PIC, or Phase PIC can change Completed or Canceled status.' : 'Chỉ Admin, Manager, Leader, Người tạo, PIC chính hoặc PIC Phase mới được thao tác trạng thái Hoàn thành / Hủy.');
      return;
    }
    try {
      await updateTrackedTask(task.id, {
        status: nextStatus,
        workflow_status: nextStatus === 'done' ? 'completed' : nextStatus === 'todo' ? 'not_started' : nextStatus,
      }, undefined, { isPhasePic, isCreator });
      toast.success(lang === 'en' ? 'Status updated' : 'Đã cập nhật trạng thái');
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || (lang === 'en' ? 'Failed to update status' : 'Không thể cập nhật trạng thái'));
    }
  };

  const handleQuickUpdateTask = async (task: any, patch: Record<string, unknown>, successMsg: string) => {
    const isPhasePic = Boolean(task?.workflow_phase_id && picPhaseIds.has(String(task.workflow_phase_id)));
    try {
      await updateTrackedTask(task.id, patch as any, undefined, { isPhasePic });
      toast.success(successMsg);
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || (lang === 'en' ? 'Failed to update task' : 'Không thể cập nhật công việc'));
    }
  };

  const filteredTasks = tasks.filter(t => {
    if(searchParams.get('department_id')&&((t.project?.department_id||t.campaign?.department_id||t.department_id||'unassigned')!==searchParams.get('department_id')))return false;
    if(searchParams.get('project_id')&&t.project_id!==searchParams.get('project_id'))return false;
    if(searchParams.get('campaign_id')&&(t.campaign_id!==searchParams.get('campaign_id')||t.project_id))return false;

    // Phân quyền tầm view theo 3 cấp: Manager/Admin -> Leader -> Staff
    if (!isManager) {
      const coAssigneeIds = ((((t as any).custom_fields as any)?.assignee_ids as any[]) || []).map(String);
      const isMyTask = Boolean(profileId && (String(t.assignee_id) === String(profileId) || coAssigneeIds.includes(String(profileId))));
      const isCreator = Boolean(profileId && String(t.created_by) === String(profileId));
      const hasMySubtask = Boolean(profileId && (t.checklist_items || []).some((ci: any) => String(ci.created_by) === String(profileId) || String(ci.assignee_id) === String(profileId)));
      const isMyParentTask = Boolean(profileId && (t as any).checklist_parent && (String((t as any).checklist_parent.assignee_id) === String(profileId) || String((t as any).checklist_parent.created_by) === String(profileId)));

      if (isStaff) {
        const isInMyPicPhase = Boolean(t.workflow_phase_id && picPhaseIds.has(String(t.workflow_phase_id)));
        // Staff thường: Chỉ thấy phạm vi công việc mình được giao / tạo / liên quan trực tiếp hoặc thuộc Phase mình làm PIC
        if (!(isMyTask || isCreator || hasMySubtask || isMyParentTask || isInMyPicPhase)) return false;
      }
    }

    // 1. Status Filter
    const taskDept = t.department_id || t.department?.id || t.project?.department_id || t.campaign?.department_id;
    if(departmentFilter && String(taskDept) !== String(departmentFilter)) return false;
    if(statusFilter==='open'){if(!taskOpen(t))return false;}
    else if(statusFilter==='done'||statusFilter==='completed'){if(!taskDone(t))return false;}
    else if(statusFilter==='overdue'){if(!taskOverdue(t,calendarDay(today.toISOString())!))return false;}
    else if (statusFilter !== 'all') {
      const ms = mapStatus(t.status || '');
      const mapped = ms === 'in-progress' ? 'in_progress' : ms;
      if (mapped !== statusFilter && t.status?.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
    }

    // 2. Priority Filter
    if (priorityFilter !== 'all') {
      const p = mapPriority(t.priority).toLowerCase();
      if (p !== priorityFilter.toLowerCase()) {
        return false;
      }
    }

    // 3. Assignee Filter
    if (assigneeFilter !== 'all') {
      const coAssigneeIds = ((((t as any).custom_fields as any)?.assignee_ids as any[]) || []).map(String);
      if (assigneeFilter === 'me') {
        const matchesMe = String(t.assignee_id) === String(profileId) || coAssigneeIds.includes(String(profileId));
        if (!matchesMe) return false;
      } else if (assigneeFilter === 'unassigned') {
        if ((t.assignee_id || t.assignee) || coAssigneeIds.length > 0) return false;
      } else {
        const match = String(t.assignee_id) === String(assigneeFilter) || String(t.assignee?.id) === String(assigneeFilter) || coAssigneeIds.includes(String(assigneeFilter));
        if (!match) return false;
      }
    }

    // 4. Department
    if (departmentParam && t.department?.name !== departmentParam) {
      return false;
    }
    if (departmentFilter) {
      const taskDept = String(t.project?.department_id || t.campaign?.department_id || t.department_id || '');
      if (taskDept !== String(departmentFilter)) return false;
    }

    // 5. Calendar Filter (Custom inline calendar & presets)
    const isDone = taskDone(t);
    const completedDateMatch = completedTaskDateMatch(t, {
      calendar: calendarFilter, customStart: customStartDate, customEnd: customEndDate,
      queryStart: startParam, queryEnd: endParam,
    });
    if (completedDateMatch !== null) {
      if (!completedDateMatch) return false;
    } else if (calendarFilter !== 'all') {
      if (!checkDateMatch(t.start_date, t.due_date, calendarFilter, customStartDate, customEndDate, isDone)) {
        return false;
      }
    } else if (customStartDate || customEndDate) {
      if (!checkDateMatch(t.start_date, t.due_date, 'custom', customStartDate, customEndDate, isDone)) {
        return false;
      }
    } else if (startParam || endParam) {
      if (startParam && t.due_date && calendarDay(t.due_date)! < startParam) return false;
      if (endParam && t.due_date && calendarDay(t.due_date)! > endParam) return false;
    }

    // 6. Shortcut scope
    if (shortcutScope) {
      if (String(t.assignee_id) !== String(profileId)) {
        return false;
      }
      if (shortcutScope === 'due-soon') {
        if (!(taskDueWithin(t,calendarDay(today.toISOString())!,calendarDay(inSevenDays.toISOString())!))) {
          return false;
        }
      } else if (shortcutScope === 'overdue') {
        if (!(taskOverdue(t,calendarDay(today.toISOString())!))) {
          return false;
        }
      }
    }

    // 7. Search
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const match = (t.title?.toLowerCase().includes(term) || t.task_ref?.toLowerCase().includes(term));
      if (!match) return false;
    }

    return true;
  });

  const visibleSelectedTasks = visibleTaskSelection(selectedTasks,filteredTasks);
  const canBulkComplete = trackingAvailable && (
    canCloseOrCancelTask(profile) ||
    (visibleSelectedTasks.length > 0 && visibleSelectedTasks.every(id => {
      const row = filteredTasks.find(t => String(t.id) === String(id)) || tasks.find(t => String(t.id) === String(id));
      const isRowCreator = Boolean(profileId && row?.created_by != null && String(row.created_by) === String(profileId));
      return isRowCreator || Boolean(row?.workflow_phase_id && picPhaseIds.has(String(row.workflow_phase_id)));
    }))
  );
  useEffect(() => {
    setSelectedTasks(current => visibleTaskSelection(current,filteredTasks));
  }, [filteredTasks]);

  const groupedTasks = useMemo(() => {
    if (groupBy === 'none') return { 'All Tasks': filteredTasks };
    const groups: Record<string, typeof filteredTasks> = {};
    filteredTasks.forEach(t => {
      let key = 'Other';
      if (groupBy === 'department') key = t.department?.name || t.project?.department?.name || t.campaign?.department?.name || 'Chưa phân phòng ban';
      else if (groupBy === 'project') key = t.project?.name || t.campaign?.name || 'No Project';
      if (groupBy === 'assignee') key = t.assignee?.name || 'Unassigned';
      if (groupBy === 'status') key = mapStatus(t.status).toUpperCase();
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    return groups;
  }, [filteredTasks, groupBy]);

  return (
    <TaskListLayout panelKey={isModalOpen ? 'create' : detailDrawerOpen ? 'detail' : null}>
      <div className="task-list-main" data-detail-open={Boolean(selectedTask || parentDrawer)}>
        {error && <p role="alert">{error}</p>}
        <div ref={toolbarContainerRef} className="w-full">
          <TaskListToolbar
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            statusFilter={statusFilter}
            onStatusChange={setStatusFilter}
            assigneeFilter={assigneeFilter}
            onAssigneeChange={setAssigneeFilter}
            departmentFilter={departmentFilter}
            onDepartmentChange={setDepartmentFilter}
            departments={availableDepartments}
            isDepartmentDisabled={availableDepartments.length===0}
            calendarFilter={calendarFilter}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onSelectCalendarPreset={preset => {
              setCalendarFilter(preset);
              setCustomStartDate('');
              setCustomEndDate('');
            }}
            onApplyCustomDateRange={(start, end) => {
              setCalendarFilter('custom');
              setCustomStartDate(start);
              setCustomEndDate(end);
            }}
            onClearDateRange={() => {
              setCalendarFilter('all');
              setCustomStartDate('');
              setCustomEndDate('');
            }}
            priorityFilter={priorityFilter}
            onPriorityChange={setPriorityFilter}
            groupBy={groupBy}
            onGroupChange={setGroupBy}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={handleResetFilters}
            people={allPeople}
            currentUserId={profile?.id}
            currentUserName={profile?.name || 'Me'}
            currentUserAvatar={profile?.avatar_url}
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            onCreate={handleNewTask}
            canCreateTask={canCreateTask}
          />
        </div>

        {shortcutScope && (
          <div className="task-list-scope mb-4">
            {t('tasks.filteringScope', {
              scope: shortcutScope === 'mine'
                ? t('tasks.filterMine')
                : shortcutScope === 'due-soon'
                ? t('tasks.filterDueSoon')
                : t('tasks.filterOverdue')
            })}
          </div>
        )}

        <TaskListCollection
          loading={loading}
          filteredTasks={filteredTasks}
          groupedTasks={groupedTasks}
          groupBy={groupBy}
          collapsedGroups={collapsedGroups}
          toggleGroup={toggleGroup}
          selectedTasks={visibleSelectedTasks}
          setSelectedTasks={setSelectedTasks}
          toggleSelectTask={toggleSelectTask}
          onOpenTask={task => {
            setIsModalOpen(false);
            setParentDrawer(null);
            setSelectedTask(task);
            lastUrlTaskIdRef.current = String(task.id);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.set('task', task.id);
            setSearchParams(nextParams, { replace: true });
            useRecentItemsStore.getState().addItem({
              id: String(task.id),
              title: task.title,
              kind: (task as any).parent_task_id ? "subtask" : "task",
              path: `/tasks?task=${task.id}`,
            });
          }}
          deletingIds={deletingIds}
          onStatusChange={handleTaskStatusChange}
          onQuickUpdateTask={handleQuickUpdateTask}
          people={people as any}
          picPhaseIds={picPhaseIds}
        />

        <TaskListBulkActions
          selectedTasks={visibleSelectedTasks}
          onComplete={handleBulkComplete}
          busy={actions.busy}
          canComplete={canBulkComplete}
          onDelete={(anchorEl) => { setBulkDeleteAnchor(anchorEl ? { el: anchorEl, rect: captureAnchorRect(anchorEl) } : null); setIsBulkDeleteModalOpen(true); }}
          onClear={() => setSelectedTasks([])}
        />
      </div>

      {detailDrawerOpen && (
        <div
          data-drawer-backdrop="true"
          className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:hidden backdrop-blur-xs transition-opacity"
          onClick={closeTaskAndClearParam}
          aria-hidden="true"
        />
      )}

      {/* Persistent Right Detail Panel — synced with Projects/Campaigns (zero slide replay on Back or view switch) */}
      {typeof document !== 'undefined' && createPortal(
        <>
          {detailDrawerOpen && (
            <div
              data-drawer-backdrop="true"
              className="fixed inset-0 bg-slate-900/35 dark:bg-slate-900/60 z-[65] xl:hidden xl:backdrop-blur-xs"
              onClick={closeTaskAndClearParam}
              aria-hidden="true"
            />
          )}
          <div
            ref={detailDrawerRef}
            inert={!detailDrawerOpen}
            aria-hidden={!detailDrawerOpen}
            data-lg-tint={
              parentDrawer?.kind === 'campaign'
                ? 'campaign'
                : parentDrawer?.kind === 'project'
                  ? 'project'
                  : selectedTask?.status === 'done' || selectedTask?.status === 'completed'
                    ? 'done'
                    : 'task'
            }
            style={{ '--panel-width': `${drawerWidth}px` } as React.CSSProperties}
            className={`dashboard-detail-drawer bg-white dark:bg-[#0a192f] shrink-0 ${
              detailDrawerOpen
                ? 'w-full max-w-full xl:max-w-[min(var(--panel-width),50vw)] xl:w-[var(--panel-width)] opacity-100 pointer-events-auto border ' +
                  (parentDrawer?.kind === 'campaign'
                    ? 'shadow-drawer-campaign border-amber-500/20'
                    : parentDrawer?.kind === 'project'
                      ? 'shadow-drawer-project border-violet-500/20'
                      : 'shadow-drawer-task border-blue-500/20')
                : 'w-0 min-w-0 shadow-none border-0 opacity-0 pointer-events-none'
            } z-[95] xl:z-[70] ${!drawerResizing ? 'transition-[width,opacity] duration-200 ease-out' : ''}`}
          >
        {detailDrawerOpen && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setDrawerResizing(true); }}
            title={lang === 'en' ? 'Drag to resize panel' : 'Kéo để thay đổi độ rộng bảng'}
            className="hidden xl:grid place-items-center absolute left-0 inset-y-0 w-3.5 cursor-col-resize z-30 group/resize select-none"
          >
            <div className={`w-1 rounded-full transition-all duration-200 ${drawerResizing ? 'bg-blue-500 h-16 w-1.5 shadow-xs' : 'h-12 bg-slate-300/80 dark:bg-slate-600/80 group-hover/resize:bg-blue-500 group-hover/resize:h-16 group-hover/resize:w-1.5 shadow-xs'}`} />
          </div>
        )}

        {parentDrawer ? (
          <ProjectCampaignDetailPanel
            embedded
            item={{
              id: parentDrawer.id,
              name: parentDrawer.name || (parentDrawer.kind === 'campaign' ? t('projects.campaigns') : t('projects.projects')),
            }}
            kind={parentDrawer.kind}
            onClose={closeTaskAndClearParam}
            onOpenSubtask={(subtask, subKind) => {
              const rawId = String(subtask.id).replace(/^(ps|cs)-/, '');
              const prefixedId = taskKey(subKind, rawId);
              const matched = tasks.find(item => String(item.id) === prefixedId || String(item.id) === rawId);
              openTaskInPlaceFromParent(
                matched || {
                  ...subtask,
                  id: prefixedId,
                  ...(subKind === 'project_subtask'
                    ? { project_id: parentDrawer.id, project: { id: parentDrawer.id, name: parentDrawer.name } }
                    : { campaign_id: parentDrawer.id, campaign: { id: parentDrawer.id, name: parentDrawer.name } }),
                }
              );
            }}
            onOpenTask={(task) => {
              const taskId = String(task.id);
              const matched = tasks.find(item => String(item.id) === taskId);
              openTaskInPlaceFromParent(
                matched || {
                  ...task,
                  id: taskId,
                  ...(parentDrawer.kind === 'project'
                    ? { project_id: parentDrawer.id, project: task.project || { id: parentDrawer.id, name: parentDrawer.name } }
                    : { campaign_id: parentDrawer.id, campaign: task.campaign || { id: parentDrawer.id, name: parentDrawer.name } }),
                }
              );
            }}
            onUpdated={() => void refetch()}
          />
        ) : selectedTask ? (
          (selectedTask.id.startsWith('ps-') || selectedTask.id.startsWith('cs-')) ? (
            <SubtaskDetailPanel
              embedded
              commentsFocusToken={commentsFocusToken}
              subtask={{ ...selectedTask, id: selectedTask.id.slice(3) }}
              entityType={selectedTask.id.startsWith('ps-') ? 'project_subtask' : 'campaign_subtask'}
              parentName={selectedTask.project?.name || selectedTask.campaign?.name}
              profile={profile}
              people={allPeople as any}
              onClose={closeTaskAndClearParam}
              onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}
              onUpdated={updated => {
                if (updated) setSelectedTask((current: any) => ({ ...current, ...updated, id: current.id }));
                void refetch();
              }}
            />
          ) : (
            <TaskDetailPanel
              embedded
              commentsFocusToken={commentsFocusToken}
              task={selectedTask}
              isOpen
              onClose={closeTaskAndClearParam}
              onOpenParent={({ kind, id, name }) => setParentDrawer({ kind, id, name })}
              onTaskUpdated={(updated) => {
                if (updated) setSelectedTask((current: any) => ({ ...current, ...updated }));
                refetch();
              }}
            />
          )
        ) : null}
          </div>
        </>,
        document.body
      )}

      <TaskModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSuccess={refetch} />
      <ConfirmDeleteModal
        isOpen={isBulkDeleteModalOpen}
        title={t('tasks.deleteSelectedTitle')}
        message={t('tasks.deleteSelectedConfirm')}
        anchorEl={bulkDeleteAnchor?.el}
        anchorRect={bulkDeleteAnchor?.rect}
        onConfirm={handleBulkDelete}
        onCancel={() => { setIsBulkDeleteModalOpen(false); setBulkDeleteAnchor(null); }}
      />
      <ConfirmDeleteModal
        isOpen={!!taskToDelete}
        title={t('tasks.deleteTaskTitle')}
        message={t('tasks.deleteTaskConfirm')}
        onConfirm={handleSingleDelete}
        onCancel={() => setTaskToDelete(null)}
      />
    </TaskListLayout>
  );
};
