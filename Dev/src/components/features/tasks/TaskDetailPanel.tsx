import { createPortal } from 'react-dom';
import {useReadEntityNotifications} from '../../../hooks/useReadEntityNotifications';
import {useTaskDetailVisibility} from '../../../hooks/useTaskDetailVisibility';
import {useSmartDrawerOutsideClose} from '../../../hooks/useSmartDrawerOutsideClose';
import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Clock, User, Calendar, AlignLeft, Edit3, Save, ListTodo, Plus, Trash2, ChevronDown, ArrowLeft, ChevronRight } from '../../common/icons';
import { TaskComments } from '../comments/TaskComments';
import { supabase } from '../../../services/supabase';
import { useAuthStore } from '../../../store/authStore';
import { notifyTaskParticipants } from '../../../services/taskNotifications';
import { Avatar } from '../../common/Avatar';
import { useTranslation } from '../../../i18n/translations';
import toast from 'react-hot-toast';
import {useMobileReadOnly} from '../../../hooks/useMobileReadOnly';
import { logTaskActivity } from '../../../services/taskActivityLogger';
import { displayDate, displayDateTime, inputDate } from '../../../lib/workflowHub';
import { WorkflowStatusPicker, canonicalWorkflowStatus, type WorkflowTaskStatus } from './WorkflowStatusPicker';
import { TaskDescriptionViewer } from './TaskDescriptionViewer';
import { TaskDescriptionEditor } from './TaskDescriptionEditor';
import { canCompleteTrackedTask, completeTrackedTask, updateTrackedTask } from '../../../services/workspaceTasks';
import { EntityActionBadges } from '../projects/EntityActionBadges';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover } from '../../common/QuickEditPopovers';
import { EntityAttachmentsSection } from '../../common/EntityAttachmentsSection';
import { useEntityAttachments } from '../../../hooks/useEntityAttachments';
import { saveTaskDeliverables, computeDeliverableQuantity, fetchTaskDeliverableMeta, type DeliverableChecklistItem } from '../../../lib/taskDeliverables';
import { priorityClass } from '../projects/projectPresentation';
import { isGlobalManager, isDepartmentLeader, canCloseOrCancelTask, isRestrictedClosingStatus, type RoleProfile } from '../../../lib/roleScope';
import { MultiSelect } from '../../common/MultiSelect';

interface TaskDetailPanelProps {
  task: any | null;
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  onOpenParent?: (target: { kind: 'project' | 'campaign'; id: string; name?: string }) => void;
  backLabel?: string;
  onTaskUpdated?: (task?: any) => void;
  floating?: boolean;
  embedded?: boolean;
  commentsFocusToken?: number;
  focusChecklistItemId?: string;
  assignablePeople?: { id: number; name: string; avatar_url?: string | null }[];
}

export const TaskDetailPanel: React.FC<TaskDetailPanelProps> = (props) => {
  const parent = (props.task as any)?.checklist_parent;
  const resolved = parent ? {...parent, id: parent.raw_id || parent.id} : props.task;
  return <TaskDetailPanelContent {...props} task={resolved} focusChecklistItemId={(props.task as any)?.checklist_item_id || props.focusChecklistItemId} />;
};

const TaskDetailPanelContent: React.FC<TaskDetailPanelProps> = ({ task, isOpen, onClose, onBack, onOpenParent, backLabel, onTaskUpdated, floating = false, embedded = false, commentsFocusToken = 0, assignablePeople, focusChecklistItemId }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const projectName = task?.project?.name || (task as any)?.project_name || null;
  const campaignName = task?.campaign?.name || (task as any)?.campaign_name || null;
  const projectId = task?.project?.id || task?.project_id || null;
  const campaignId = task?.campaign?.id || task?.campaign_id || null;
  const parentKind: 'project' | 'campaign' | null = (projectName || projectId)
    ? 'project'
    : (campaignName || campaignId)
    ? 'campaign'
    : null;
  const parentTitle = parentKind === 'project'
    ? (projectName || (lang === 'en' ? 'Project' : 'Dự án'))
    : parentKind === 'campaign'
    ? (campaignName || (lang === 'en' ? 'Campaign' : 'Chiến dịch'))
    : null;
  const rawParentId = parentKind === 'project' ? projectId : parentKind === 'campaign' ? campaignId : null;
  const resolvedParentId = rawParentId != null && String(rawParentId).trim() !== '' ? String(rawParentId) : null;

  const openParentProjectOrCampaign = () => {
    if (!parentKind || !resolvedParentId) return;
    if (onOpenParent) {
      onOpenParent({ kind: parentKind, id: resolvedParentId, name: parentTitle || undefined });
      return;
    }
    navigate(
      parentKind === 'campaign'
        ? `/projects?campaign=${resolvedParentId}`
        : `/projects?project=${resolvedParentId}`,
      { state: { canGoBack: true } }
    );
  };

  const isDirectParentBack = Boolean(!onBack && parentKind && resolvedParentId);
  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (parentKind && resolvedParentId) {
      openParentProjectOrCampaign();
      return;
    }
    onClose();
  };

  const resolvedBackLabel = isDirectParentBack
    ? lang === 'en'
      ? `Quick view & edit ${parentKind === 'campaign' ? 'Campaign' : 'Project'}: ${parentTitle}`
      : `Mở nhanh ${parentKind === 'campaign' ? 'Chiến dịch' : 'Dự án'}: ${parentTitle}`
    : backLabel || (lang === 'en' ? 'Back' : 'Quay lại');
  useTaskDetailVisibility(isOpen);
  useReadEntityNotifications('task',task?.id,isOpen&&Boolean(task));
  const readOnly=useMobileReadOnly(false);
  const profileId = useAuthStore(state => state.profile?.id);
  const profile = useAuthStore(state => state.profile);
  const [width, setWidth] = useState(500);
  const [resizing, setResizing] = useState(false);
  const [description, setDescription] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [commentFocus, setCommentFocus] = useState(0);
  const [saving, setSaving] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [canComplete, setCanComplete] = useState(false);
  const [isPhasePic, setIsPhasePic] = useState(false);
  const isTaskCreator = Boolean(profileId && task?.created_by != null && String(task.created_by) === String(profileId));
  const isTaskAssignee = Boolean(
    profileId && (
      String(task?.assignee_id || '') === String(profileId) ||
      ((((task as any)?.custom_fields?.assignee_ids) || []) as any[]).map(String).includes(String(profileId))
    )
  );
  const canOperateClosing = canComplete || canCloseOrCancelTask(profile as RoleProfile, { isPhasePic, isCreator: isTaskCreator });
  const [mentionPeople, setMentionPeople] = useState<any[]>([]);
  const [taskCollaborators, setTaskCollaborators] = useState<(string | number)[]>([]);
  const [editingTask, setEditingTask] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>([]);
  const [editPriority, setEditPriority] = useState('medium');
  const [editStartDate, setEditStartDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [taskQuantity, setTaskQuantity] = useState<string>('');
  const [editTaskQuantity, setEditTaskQuantity] = useState<string>('');
  const [targetDepartmentId, setTargetDepartmentId] = useState<string | null>(null);
  const [targetDepartmentName, setTargetDepartmentName] = useState<string | null>(null);
  const [checklistItems, setChecklistItems] = useState<DeliverableChecklistItem[]>([]);
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const focusChecklistReady = Boolean(focusChecklistItemId && checklistItems.some(item => item.id === focusChecklistItemId));
  useEffect(() => {
    if (!focusChecklistItemId || !focusChecklistReady) return;
    const frame=requestAnimationFrame(() => document.getElementById(`checklist-item-${focusChecklistItemId}`)?.scrollIntoView({block:'center'}));
    return () => cancelAnimationFrame(frame);
  }, [focusChecklistItemId, focusChecklistReady]);
  const checklistQuantity = checklistItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
  const totalChecklistQuantity = checklistQuantity + (Number(taskQuantity) || 0);
  const [currentUpdatedAt, setCurrentUpdatedAt] = useState<string | null | undefined>(task?.updated_at);

  const [showAddItemForm, setShowAddItemForm] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemDescription, setNewItemDescription] = useState('');
  const [newItemPriority, setNewItemPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [newItemQuantity, setNewItemQuantity] = useState<string>('');
  const [newItemDueDate, setNewItemDueDate] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemTitle, setEditItemTitle] = useState('');
  const [editItemDescription, setEditItemDescription] = useState('');
  const [editItemPriority, setEditItemPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [editItemQuantity, setEditItemQuantity] = useState<string>('');
  const [editItemDueDate, setEditItemDueDate] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  const isLeaderOrHigher = Boolean(profile && (isGlobalManager(profile as RoleProfile) || isDepartmentLeader(profile as RoleProfile)));
  const canAddChecklistItem = canEdit || isLeaderOrHigher;

  const taskId = task?.id;
  const isCanonicalTaskId = Boolean(taskId && !String(taskId).startsWith('ps-') && !String(taskId).startsWith('cs-') && !String(taskId).includes('::item:'));
  const reload = React.useCallback(async () => {
    if (!isOpen || !isCanonicalTaskId || !taskId) return;
    const meta = await fetchTaskDeliverableMeta('task', taskId, true);
    const details = meta || {};
    const loadedChecklist = meta?.checklist_items || [];
    const rawFallback = Number((task as any)?.custom_fields?.base_quantity)
      || Number((task as any)?.custom_fields?.quantity)
      || Number((task as any)?.quantity)
      || 0;
    const baseQuantity = computeDeliverableQuantity(
      meta?.base_quantity != null || meta?.quantity != null
        ? meta
        : { quantity: rawFallback, base_quantity: rawFallback, checklist_items: meta?.checklist_items }
    ).baseQuantity;
    const rawBase = baseQuantity > 0 ? String(baseQuantity) : '';
    setTaskQuantity(rawBase);
    setEditTaskQuantity(rawBase);
    setTargetDepartmentId(meta?.target_department_id || details.target_department_id || (task as any)?.target_department_id || null);
    setTargetDepartmentName(meta?.target_department_name || details.target_department_name || (task as any)?.target_department_name || null);
    setChecklistItems(loadedChecklist);
  }, [isOpen, isCanonicalTaskId, taskId, (task as any)?.quantity]);

  useEffect(() => {
    if (!isOpen || !isCanonicalTaskId || !taskId) return;
    const channel = supabase.channel(`realtime-activity_log-task-${taskId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_log', filter: `entity_id=eq.${taskId}` }, () => {
        void reload().catch(() => toast.error('Không thể đồng bộ thông tin công việc.'));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [isOpen, isCanonicalTaskId, taskId, reload]);

  useEffect(() => {
    setDescription(task?.description || '');
    setEditingDescription(false);
    setCommentFocus(0);
    setEditingTask(false);
    setEditTitle(task?.title || '');
    const initialAssigneeIds: string[] = [];
    if (task?.assignee_id != null && task.assignee_id !== '') {
      initialAssigneeIds.push(String(task.assignee_id));
    }
    const extraIds = Array.isArray(task?.custom_fields?.assignee_ids)
      ? task.custom_fields.assignee_ids
      : (Array.isArray(task?.custom_fields?.assignees) ? task.custom_fields.assignees : []);
    extraIds.forEach((id: any) => {
      const sId = String(id);
      if (sId && !initialAssigneeIds.includes(sId)) {
        initialAssigneeIds.push(sId);
      }
    });
    setEditAssigneeIds(initialAssigneeIds);
    setEditAssigneeId(initialAssigneeIds[0] || '');
    setEditPriority(task?.priority || 'medium');
    setEditStartDate(task?.start_date?.slice(0, 10) || '');
    setEditDueDate(task?.due_date?.slice(0, 10) || '');
    const initialQ = Number((task as any)?.custom_fields?.base_quantity)
      || Number((task as any)?.custom_fields?.quantity)
      || Number((task as any)?.quantity)
      || 0;
    const initialQStr = initialQ > 0 ? String(initialQ) : '';
    setTaskQuantity(initialQStr);
    setEditTaskQuantity(initialQStr);
    setEditingItemId(null);
    setEditItemTitle('');
    setEditItemDescription('');
    setEditItemPriority('medium');
    setEditItemQuantity('');
    setEditItemDueDate('');
    setNewItemQuantity('');
    setCurrentUpdatedAt(task?.updated_at);
    if (isOpen && isCanonicalTaskId) {
      void reload().catch(() => toast.error('Không thể đồng bộ thông tin công việc.'));
    }
  }, [task?.id, task?.title, task?.assignee_id, task?.priority, task?.start_date, task?.due_date, task?.description, isOpen, profileId, reload]);

  useEffect(() => {
    setCanEdit(false);
    setCanComplete(false);
    let active = true;
    if (isOpen && profileId != null && task?.id && !task.id.startsWith('ps-') && !task.id.startsWith('cs-')) {
      supabase.rpc('workflow_task_access', { tid: task.id, editing: true }).then(({ data }) => {
        if (!active) return;
        setCanEdit(data === true);
        if (data !== true) { setEditingDescription(false); setEditingTask(false); }
      });
      void canCompleteTrackedTask(task.id).then(value => { if (active) setCanComplete(value); }).catch(() => { if (active) setCanComplete(false); });
    }
    return () => { active = false; };
  }, [task?.id, task?.updated_at, task?.assignee_id, task?.project_id, task?.campaign_id, task?.workflow_phase_id, isOpen, profileId, profile?.role, profile?.employment_level]);

  useEffect(() => {
    let active = true;
    setMentionPeople([]);
    if (isOpen) {
      void Promise.all([
        supabase
          .from('users')
          .select('id,name,avatar_url,role,employment_level,job_title,department_id')
          .eq('is_active', true)
          .order('name'),
        supabase.from('departments').select('id,name'),
      ]).then(([usersRes, deptsRes]) => {
        if (!active) return;
        const deptMap = new Map<string, { id: any; name: string }>();
        (deptsRes.data || []).forEach((d: any) => {
          if (d?.id != null) deptMap.set(String(d.id), { id: d.id, name: d.name });
        });
        const enriched = (usersRes.data || []).map((u: any) => ({
          ...u,
          departments: u.department_id != null ? deptMap.get(String(u.department_id)) || null : null,
        }));
        setMentionPeople(enriched);
      });
    }
    return () => { active = false; };
  }, [isOpen, profileId]);

  useEffect(() => {
    let active = true;
    const ids = new Set<string | number>();
    if (task?.assignee_id) ids.add(task.assignee_id);
    if (task?.created_by) ids.add(task.created_by);
    if (task?.creator_id) ids.add(task.creator_id);
    setIsPhasePic(false);

    if (task?.workflow_phase_id) {
      supabase.from('workflow_phase_members').select('user_id, role').eq('phase_id', task.workflow_phase_id).then(({ data }) => {
        if (!active) return;
        let actorIsPic = false;
        (data || []).forEach(m => {
          if (m.user_id) ids.add(m.user_id);
          if (profileId != null && String(m.user_id) === String(profileId) && m.role === 'pic') {
            actorIsPic = true;
          }
        });
        setIsPhasePic(actorIsPic);
        setTaskCollaborators(Array.from(ids));
      });
    } else {
      setIsPhasePic(false);
      setTaskCollaborators(Array.from(ids));
    }
    return () => { active = false; };
  }, [task?.id, task?.assignee_id, task?.created_by, task?.creator_id, task?.workflow_phase_id, profileId]);


  useEffect(() => {
    if (!resizing) return;
    const move = (event: MouseEvent) => { const next = document.body.clientWidth - event.clientX; if (next >= 360 && next <= 800) setWidth(next); };
    const up = () => setResizing(false);
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [resizing]);

  const saveDescription = async (newDesc?: string) => {
    if (readOnly || !canEdit || !task) return;
    const textToSave = typeof newDesc === 'string' ? newDesc : description;
    setSaving(true);
    const { data, error } = await supabase.from('tasks').update({ description: textToSave, updated_at: new Date().toISOString() }).eq('id', task.id).select('id').maybeSingle();
    setSaving(false);
    if (error || !data) return toast.error('Không thể lưu mô tả. Kiểm tra lại quyền task.');
    await notifyTaskParticipants(task, { id: profileId, name: profile?.name, department_id: profile?.department_id }, 'task_updated');
    setDescription(textToSave);
    setEditingDescription(false); onTaskUpdated?.({ description: textToSave }); toast.success('Đã lưu mô tả');
  };

  const handleAddChecklistItem = async () => {
    if (!newItemTitle.trim() || !task || !profileId) return;
    setAddingItem(true);
    try {
      const currentDue = (task.due_date || '').slice(0, 10);
      const itemDue = (newItemDueDate || '').slice(0, 10);
      const parentDue = (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date)
        ? (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date).slice(0, 10)
        : '';
      if (itemDue && parentDue && itemDue > parentDue) {
        toast.error(lang === 'en' ? 'Checklist item deadline cannot exceed project deadline.' : 'Hạn chót đầu việc không được vượt quá hạn chót của Project/Campaign cha.');
        return;
      }
      const extendsDeadline = Boolean(itemDue && (!currentDue || itemDue > currentDue));

      const numItemQ = Number(newItemQuantity);
      const newItem: DeliverableChecklistItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newItemTitle.trim(),
        description: newItemDescription.trim() || null,
        priority: newItemPriority,
        quantity: Number.isFinite(numItemQ) && numItemQ > 0 ? numItemQ : null,
        completed: false,
        due_date: itemDue || null,
        created_by: profileId,
        created_by_name: profile?.name || (lang === 'en' ? 'Member' : 'Thành viên'),
        created_at: new Date().toISOString(),
      };

      if (extendsDeadline) {
        const nowIso = new Date().toISOString();
        await updateTrackedTask(
          task.id,
          { due_date: itemDue, updated_at: nowIso },
          currentUpdatedAt || task.updated_at
        );
        setCurrentUpdatedAt(nowIso);
        setEditDueDate(itemDue);
        onTaskUpdated?.({ ...task, due_date: itemDue, updated_at: nowIso });
        window.dispatchEvent(new Event('tasks:changed'));

        void logTaskActivity({
          workspaceId: task.workspace_id,
          userId: profileId,
          action: 'deadline_extended',
          entityType: 'task',
          entityId: task.id,
          oldValue: { due_date: task.due_date },
          newValue: { due_date: itemDue },
          metadata: {
            title: `${profile?.name || 'Thành viên'} đã kéo dài hạn chót đến ${displayDate(itemDue)} (do giao thêm việc)`,
            reason: `Thêm việc phát sinh "${newItemTitle.trim()}" có hạn chót dài hơn`,
            old_due_date: task.due_date,
            new_due_date: itemDue,
            item_title: newItemTitle.trim(),
            actor_name: profile?.name,
          },
        });
      }



      const nextItems = [...checklistItems, newItem];
      const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
      const baseQuantityValue = Number(taskQuantity) || null;
      const effectiveQuantity = nextChecklistQuantity + (baseQuantityValue || 0);

      await saveTaskDeliverables('task', task.id, {
          description: task.description || description,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profileId, task.workspace_id, checklistItems);

      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'subtask_item_added',
        entityType: 'task',
        entityId: task.id,
        metadata: {
          title: `${profile?.name || (lang === 'en' ? 'Member' : 'Thành viên')} ${lang === 'en' ? 'added checklist item' : 'đã thêm đầu việc'}: ${newItemTitle.trim()}`,
          item_title: newItemTitle.trim(),
          description: newItemDescription.trim() || null,
          priority: newItemPriority,
          due_date: itemDue || null,
          actor_name: profile?.name,
        },
      });

      setChecklistItems(nextItems);
      setNewItemTitle('');
      setNewItemDescription('');
      setNewItemPriority('medium');
      setNewItemQuantity('');
      setNewItemDueDate('');
      setShowAddItemForm(false);
      if (!extendsDeadline) {
        onTaskUpdated?.();
      }
      toast.success(extendsDeadline ? (lang === 'en' ? 'Added checklist item and extended task due date' : 'Đã thêm đầu việc và kéo dài hạn chót task') : (lang === 'en' ? 'Added checklist item' : 'Đã thêm đầu việc'));
    } catch (err: any) {
      toast.error(err?.message || 'Không thể thêm đầu việc');
    } finally {
      setAddingItem(false);
    }
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    if (!task || !profileId) return;
    const targetItem = checklistItems.find(i => i.id === itemId);
    if (!targetItem) return;
    const nextCompleted = !targetItem.completed;
    const nextItems = checklistItems.map(i => i.id === itemId ? { ...i, completed: nextCompleted, completed_at: nextCompleted ? new Date().toISOString() : null } : i);
    const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
    const baseQuantityValue = Number(taskQuantity) || null;
    const effectiveQuantity = nextChecklistQuantity + (baseQuantityValue || 0);

    setChecklistItems(nextItems);
    try {
      await saveTaskDeliverables('task', task.id, {
          description: task.description || description,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profileId, task.workspace_id, checklistItems);

      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'subtask_item_toggled',
        entityType: 'task',
        entityId: task.id,
        metadata: {
          title: `${profile?.name || 'Thành viên'} đã đánh dấu ${nextCompleted ? 'hoàn thành' : 'chưa hoàn thành'} đầu việc: ${targetItem.title}`,
          item_title: targetItem.title,
          completed: nextCompleted,
          actor_name: profile?.name,
        },
      });
      onTaskUpdated?.();
    } catch (err) {
      setChecklistItems(checklistItems);
      toast.error((err as any)?.message || 'Không thể lưu đầu việc');
      void reload().catch(() => {});
    }
  };

  const handleDeleteChecklistItem = async (itemId: string) => {
    if (!task || !profileId) return;
    const targetItem = checklistItems.find(i => i.id === itemId);
    if (!targetItem) return;
    const nextItems = checklistItems.filter(i => i.id !== itemId);
    const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
    const baseQuantityValue = Number(taskQuantity) || null;
    const effectiveQuantity = nextChecklistQuantity + (baseQuantityValue || 0);

    setChecklistItems(nextItems);
    try {
      await saveTaskDeliverables('task', task.id, {
          description: task.description || description,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profileId, task.workspace_id, checklistItems);

      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'subtask_item_deleted',
        entityType: 'task',
        entityId: task.id,
        metadata: {
          title: `${profile?.name || 'Thành viên'} đã xóa đầu việc: ${targetItem.title}`,
          item_title: targetItem.title,
          actor_name: profile?.name,
        },
      });
      onTaskUpdated?.();
    } catch (err) {
      setChecklistItems(checklistItems);
      toast.error((err as any)?.message || 'Không thể lưu đầu việc');
      void reload().catch(() => {});
    }
  };

  const handleStartEditChecklistItem = (item: DeliverableChecklistItem) => {
    setEditingItemId(item.id);
    setEditItemTitle(item.title);
    setEditItemDescription(item.description || '');
    setEditItemPriority((item.priority as any) || 'medium');
    setEditItemQuantity(item.quantity != null ? String(item.quantity) : '');
    setEditItemDueDate((item.due_date || '').slice(0, 10));
  };

  const handleCancelEditChecklistItem = () => {
    setEditingItemId(null);
    setEditItemTitle('');
    setEditItemDescription('');
    setEditItemPriority('medium');
    setEditItemQuantity('');
    setEditItemDueDate('');
  };

  const handleSaveEditChecklistItem = async (itemId: string) => {
    if (!editItemTitle.trim() || !task || !profileId) return;
    setSavingItem(true);
    try {
      const currentDue = (task.due_date || '').slice(0, 10);
      const itemDue = (editItemDueDate || '').slice(0, 10);
      const parentDue = (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date)
        ? (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date).slice(0, 10)
        : '';
      if (itemDue && parentDue && itemDue > parentDue) {
        toast.error(lang === 'en' ? 'Checklist item deadline cannot exceed project deadline.' : 'Hạn chót đầu việc không được vượt quá hạn chót của Project/Campaign cha.');
        return;
      }
      const extendsDeadline = Boolean(itemDue && (!currentDue || itemDue > currentDue));

      if (extendsDeadline) {
        const nowIso = new Date().toISOString();
        await updateTrackedTask(
          task.id,
          { due_date: itemDue, updated_at: nowIso },
          currentUpdatedAt || task.updated_at
        );
        setCurrentUpdatedAt(nowIso);
        setEditDueDate(itemDue);
        onTaskUpdated?.({ ...task, due_date: itemDue, updated_at: nowIso });
        window.dispatchEvent(new Event('tasks:changed'));

        void logTaskActivity({
          workspaceId: task.workspace_id,
          userId: profileId,
          action: 'deadline_extended',
          entityType: 'task',
          entityId: task.id,
          oldValue: { due_date: task.due_date },
          newValue: { due_date: itemDue },
          metadata: {
            title: `${profile?.name || 'Thành viên'} đã kéo dài hạn chót đến ${displayDate(itemDue)} (do cập nhật đầu việc)`,
            reason: `Cập nhật đầu việc "${editItemTitle.trim()}" có hạn chót dài hơn`,
            old_due_date: task.due_date,
            new_due_date: itemDue,
            item_title: editItemTitle.trim(),
            actor_name: profile?.name,
          },
        });
      }

      const numItemQ = Number(editItemQuantity);
      const nextItems = checklistItems.map(i => i.id === itemId ? {
        ...i,
        title: editItemTitle.trim(),
        description: editItemDescription.trim() || null,
        priority: editItemPriority,
        quantity: Number.isFinite(numItemQ) && numItemQ > 0 ? numItemQ : null,
        due_date: itemDue || null,
      } : i);
      const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
      const baseQuantityValue = Number(taskQuantity) || null;
      const effectiveQuantity = nextChecklistQuantity + (baseQuantityValue || 0);

      await saveTaskDeliverables('task', task.id, {
          description: task.description || description,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profileId, task.workspace_id, checklistItems);

      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'subtask_item_updated',
        entityType: 'task',
        entityId: task.id,
        metadata: {
          title: `${profile?.name || (lang === 'en' ? 'Member' : 'Thành viên')} ${lang === 'en' ? 'updated checklist item' : 'đã cập nhật đầu việc'}: ${editItemTitle.trim()}`,
          item_title: editItemTitle.trim(),
          description: editItemDescription.trim() || null,
          priority: editItemPriority,
          due_date: itemDue || null,
          actor_name: profile?.name,
        },
      });

      setChecklistItems(nextItems);
      handleCancelEditChecklistItem();
      if (!extendsDeadline) {
        onTaskUpdated?.();
      }
      toast.success(extendsDeadline ? (lang === 'en' ? 'Updated item and extended task deadline' : 'Đã cập nhật đầu việc và kéo dài hạn chót task') : (lang === 'en' ? 'Updated checklist item' : 'Đã cập nhật đầu việc'));
    } catch (err: any) {
      toast.error(err?.message || 'Không thể cập nhật đầu việc');
    } finally {
      setSavingItem(false);
    }
  };

  const assigneeOptions = React.useMemo(() => {
    const list = (assignablePeople && assignablePeople.length > 0) ? assignablePeople : mentionPeople;
    const opts = (list || []).map((person: any) => {
      const deptName = person.departments?.name || person.department_name || person.department?.name || '';
      return {
        value: String(person.id),
        label: deptName ? `${person.name} (${deptName})` : person.name,
      };
    });
    if (task?.assignee_id != null && task.assignee?.name && !opts.some(o => o.value === String(task.assignee_id))) {
      opts.unshift({
        value: String(task.assignee_id),
        label: task.assignee.name,
      });
    }
    return opts;
  }, [assignablePeople, mentionPeople, task?.assignee_id, task?.assignee?.name]);

  const saveTaskDetails = async () => {
    if (readOnly || !canEdit || !task || !editTitle.trim()) return;
    if (editStartDate && editDueDate && editStartDate > editDueDate) {
      toast.error(lang === 'en' ? 'Start date must be before the due date.' : 'Ngày bắt đầu phải trước hạn chót.');
      return;
    }
    setSaving(true);
    const nowIso = new Date().toISOString();
    const primaryAssigneeId = editAssigneeIds.length > 0 ? Number(editAssigneeIds[0]) : (editAssigneeId ? Number(editAssigneeId) : null);
    const assigneeIdsNum = editAssigneeIds.map(Number).filter(n => Number.isFinite(n) && n > 0);
    const numQ = Number(editTaskQuantity);
    const baseQuantityValue = Number.isFinite(numQ) && numQ > 0 ? numQ : null;
    const effectiveQuantity = (baseQuantityValue || 0) + checklistQuantity;

    const updatedCustomFields = {
      ...(task.custom_fields || {}),
      assignee_ids: assigneeIdsNum,
      quantity: effectiveQuantity,
      base_quantity: baseQuantityValue,
    };
    const values: any = {
      title: editTitle.trim(),
      assignee_id: primaryAssigneeId,
      custom_fields: updatedCustomFields,
      priority: editPriority,
      start_date: editStartDate || null,
      due_date: editDueDate || null,
      updated_at: nowIso,
    };
    let query = supabase.from('tasks').update(values).eq('id', task.id);
    if (currentUpdatedAt || task.updated_at) {
      query = query.eq('updated_at', currentUpdatedAt || task.updated_at);
    }
    const { data, error } = await query.select('id,updated_at').maybeSingle();
    setSaving(false);
    if (error || !data) {
      if (!data && (currentUpdatedAt || task.updated_at)) {
        return toast.error(lang === 'en' ? 'Task was modified by another user. Please refresh to view the latest version.' : 'Task đã được người khác chỉnh sửa. Vui lòng làm mới trang để xem phiên bản mới nhất.');
      }
      return toast.error(lang === 'en' ? 'Could not save task changes. Check task permissions.' : 'Không thể lưu task. Kiểm tra lại quyền chỉnh sửa.');
    }
    setCurrentUpdatedAt(data.updated_at || nowIso);
    const actorName = profile?.name || 'Thành viên';
    if (editTitle.trim() !== (task.title || '').trim()) {
      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'task_updated',
        entityType: 'task',
        entityId: task.id,
        oldValue: { title: task.title },
        newValue: { title: editTitle.trim() },
        metadata: {
          field: 'title',
          title: `${actorName} đã đổi tiêu đề: "${task.title}" → "${editTitle.trim()}"`,
          actor_name: actorName,
        },
      });
    }
    const oldDue = (task.due_date || '').slice(0, 10);
    const newDue = (editDueDate || '').slice(0, 10);
    if (newDue !== oldDue) {
      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'task_updated',
        entityType: 'task',
        entityId: task.id,
        oldValue: { due_date: task.due_date },
        newValue: { due_date: editDueDate || null },
        metadata: {
          field: 'due_date',
          title: `${actorName} đã đổi hạn chót: ${displayDate(oldDue)} → ${displayDate(newDue)}`,
          actor_name: actorName,
        },
      });
    }
    const oldStart = (task.start_date || '').slice(0, 10);
    const newStart = (editStartDate || '').slice(0, 10);
    if (newStart !== oldStart) {
      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'task_updated',
        entityType: 'task',
        entityId: task.id,
        oldValue: { start_date: task.start_date },
        newValue: { start_date: editStartDate || null },
        metadata: {
          field: 'start_date',
          title: `${actorName} đã đổi ngày bắt đầu: ${displayDate(oldStart)} → ${displayDate(newStart)}`,
          actor_name: actorName,
        },
      });
    }
    const oldAssigneeId = task.assignee_id == null ? '' : String(task.assignee_id);
    if (editAssigneeId !== oldAssigneeId) {
      const oldName = task.assignee?.name || 'Chưa gán';
      const newPerson = (assignablePeople || mentionPeople).find(item => String(item.id) === editAssigneeId);
      const newName = newPerson?.name || (editAssigneeId ? 'Thành viên' : 'Chưa gán');
      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'task_updated',
        entityType: 'task',
        entityId: task.id,
        oldValue: { assignee_id: task.assignee_id },
        newValue: { assignee_id: editAssigneeId ? Number(editAssigneeId) : null },
        metadata: {
          field: 'assignee',
          title: `${actorName} đã đổi người thực hiện: ${oldName} → ${newName}`,
          actor_name: actorName,
        },
      });
    }
    if (editPriority !== (task.priority || 'medium')) {
      void logTaskActivity({
        workspaceId: task.workspace_id,
        userId: profileId,
        action: 'task_updated',
        entityType: 'task',
        entityId: task.id,
        oldValue: { priority: task.priority },
        newValue: { priority: editPriority },
        metadata: {
          field: 'priority',
          title: `${actorName} đã đổi độ ưu tiên: ${task.priority || 'medium'} → ${editPriority}`,
          actor_name: actorName,
        },
      });
    }

    try {
      await saveTaskDeliverables(
        'task',
        task.id,
        {
          _notification_core_version: data.updated_at,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          description: task.description || description,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
        },
        profileId,
        task.workspace_id,
      );
    } catch (failure: any) {
      onTaskUpdated?.(values);
      return toast.error(failure?.message || 'Đã lưu thông tin task nhưng chưa lưu được số lượng. Vui lòng thử lại.');
    }
    setTaskQuantity(baseQuantityValue != null ? String(baseQuantityValue) : '');
    setEditTaskQuantity(baseQuantityValue != null ? String(baseQuantityValue) : '');

    const person = (assignablePeople || mentionPeople).find(item => String(item.id) === (primaryAssigneeId != null ? String(primaryAssigneeId) : ''));
    const updatedTask = {
      ...task,
      ...values,
      assignee_id: primaryAssigneeId,
      custom_fields: updatedCustomFields,
      assignee: person ? { id: person.id, name: person.name, avatar_url: person.avatar_url } : null
    };
    await notifyTaskParticipants(task, { id: profileId, name: profile?.name, department_id: profile?.department_id }, 'task_updated');
    setEditingTask(false);
    onTaskUpdated?.(updatedTask);
    window.dispatchEvent(new Event('tasks:changed'));
    toast.success(lang === 'en' ? 'Task updated' : 'Đã cập nhật task');
  };

  const completeTask = async () => {
    if (readOnly || !task || ['done', 'completed', 'complete'].includes((task.status || '').toLowerCase())) return;
    if (!canOperateClosing) {
      toast.error(lang === 'en' ? 'Only Admin / Manager / Leader / Phase PIC can complete tasks.' : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác trạng thái Hoàn thành.');
      return;
    }
    if (!canComplete) return;
    setSaving(true);
    try { await completeTrackedTask(task.id, { isPhasePic }); }
    catch (error: any) { setSaving(false); return toast.error(error?.message || 'Không thể hoàn thành task. Kiểm tra lại quyền task.'); }
    setSaving(false);
    await notifyTaskParticipants(task, { id: profileId, name: profile?.name, department_id: profile?.department_id }, 'task_completed');
    onTaskUpdated?.({ status: 'done',workflow_status:'completed' }); window.dispatchEvent(new Event('tasks:changed'));toast.success('Task đã hoàn thành');
  };

  const [detailQuickEdit, setDetailQuickEdit] = useState<null | 'assignee' | 'timeline'>(null);
  const detailAssigneeRef = useRef<HTMLButtonElement>(null);
  const detailTimelineRef = useRef<HTMLButtonElement>(null);
  const taskAttachKind = task?.id?.startsWith('ps-') ? 'project_subtask' : task?.id?.startsWith('cs-') ? 'campaign_subtask' : 'task';
  const taskAttachId = task?.id ? String(task.id).replace(/^(ps|cs)-/, '') : undefined;
  const taskAttachments = useEntityAttachments(taskAttachKind, taskAttachId, (task as any)?.attachment_url);

  const applyQuickTaskPatch = async (patch: Record<string, unknown>, successMsg: string) => {
    if (!task || !canEdit || readOnly) return;
    setSaving(true);
    try {
      await updateTrackedTask(task.id, patch as any, undefined, { isPhasePic });
      toast.success(successMsg);
      onTaskUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || (lang === 'en' ? 'Failed to update task' : 'Không thể cập nhật công việc'));
    } finally {
      setSaving(false);
    }
  };

    const handleTaskPriorityChange = async (newPriority: string) => {
    if (readOnly || !canEdit || !task || saving) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('tasks')
      .update({ priority: newPriority, updated_at: nowIso })
      .eq('id', task.id);
    setSaving(false);
    if (error) {
      toast.error(error.message || 'Lỗi cập nhật mức ưu tiên');
      return;
    }
    onTaskUpdated?.({ priority: newPriority });
    window.dispatchEvent(new Event('tasks:changed'));
    toast.success(lang === 'en' ? 'Priority updated' : 'Đã cập nhật mức ưu tiên');
  };

  const handleTaskStatusChange = async (newStatus: string) => {
    if (readOnly || !canEdit || !task || saving) return;
    if (!canOperateClosing && (isRestrictedClosingStatus(newStatus) || isRestrictedClosingStatus(task.status) || isRestrictedClosingStatus(task.workflow_status))) {
      toast.error(lang === 'en' ? 'Only Admin / Manager / Leader / Phase PIC can set Completed or Canceled.' : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác trạng thái Completed / Canceled.');
      return;
    }
    if (newStatus === 'completed') {
      if (!canComplete) {
        toast.error(lang === 'en' ? 'Cannot complete task' : 'Không thể hoàn thành task');
        return;
      }
      await completeTask();
      return;
    }
    setSaving(true);
    const nowIso = new Date().toISOString();
    const canonicalStatus = newStatus === 'active' ? 'in_progress' : newStatus;
    const { error } = await supabase
      .from('tasks')
      .update({ status: canonicalStatus, updated_at: nowIso })
      .eq('id', task.id);
    setSaving(false);
    if (error) {
      toast.error(error.message || 'Lỗi cập nhật trạng thái');
      return;
    }
    onTaskUpdated?.({ status: canonicalStatus });
    window.dispatchEvent(new Event('tasks:changed'));
    toast.success(lang === 'en' ? 'Status updated' : 'Đã cập nhật trạng thái');
  };

  const changePhaseTaskStatus = async (stage: WorkflowTaskStatus): Promise<void> => {
    if (readOnly||!canEdit || !task) return;
    if (!canOperateClosing && (isRestrictedClosingStatus(stage) || isRestrictedClosingStatus(task.status) || isRestrictedClosingStatus(task.workflow_status))) {
      const msg = lang === 'en' ? 'Only Admin / Manager / Leader / Phase PIC can set Completed or Canceled.' : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác trạng thái Completed / Canceled.';
      toast.error(msg);
      throw new Error(msg);
    }
    setSaving(true);
    const status = canonicalWorkflowStatus[stage];
    const { data, error } = await supabase.from('tasks').update({ status, workflow_status: stage, updated_at: new Date().toISOString() }).eq('id', task.id).select('id').maybeSingle();
    setSaving(false);
    if (error || !data) { toast.error(error?.message || 'Bạn không còn quyền cập nhật task.'); throw new Error('Task status update denied'); }
    onTaskUpdated?.({ status, workflow_status: stage });
    window.dispatchEvent(new Event('tasks:changed'));
  };

  const panelRef = useRef<HTMLDivElement>(null);

  // Smart auto-close detail drawer: collapse only on empty space clicks; keep open when clicking interactive UI
  useSmartDrawerOutsideClose({
    isOpen: isOpen && !embedded,
    disabled: resizing,
    drawerRef: panelRef,
    onClose,
  });

  const drawerNode = (
    <>
      {isOpen && !embedded && (
        <div 
          data-drawer-backdrop="true"
          className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:hidden backdrop-blur-xs transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div 
        ref={panelRef}
        inert={!isOpen} 
        aria-hidden={!isOpen} 
        data-task-detail={embedded ? undefined : 'true'}
        data-lg-tint={embedded ? undefined : (['done', 'completed', 'complete'].includes(String(task?.status || '').toLowerCase()) ? 'done' : 'task')}
        style={{ '--task-panel-width': `${width}px` } as React.CSSProperties}
        className={embedded ? 'grid grid-rows-[auto_minmax(0,1fr)] h-full min-h-0 w-full bg-white dark:bg-[#0a192f]' : `dashboard-detail-drawer bg-white dark:bg-[#0a192f] shrink-0 ${isOpen ? 'w-full max-w-full xl:max-w-[calc(100vw-32px)] xl:w-[var(--task-panel-width)] xl:max-w-[min(var(--task-panel-width),50vw)] shadow-drawer-task border border-blue-500/20 opacity-100 pointer-events-auto drawer-slide-in' : 'w-0 min-w-0 shadow-none border-0 opacity-0 pointer-events-none'} ${floating ? 'z-[110]' : 'z-[70]'} ${!resizing ? 'transition-[width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''}`}
      >
        {isOpen && !embedded && <div onMouseDown={() => setResizing(true)} className="hidden xl:block absolute left-0 inset-y-0 w-2 -translate-x-1/2 cursor-col-resize z-10" />}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-6 py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
          <div className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
            {isDirectParentBack ? (
              <button
                type="button"
                onClick={handleBack}
                className={`min-h-[44px] xl:min-h-[34px] -ml-2 px-2.5 rounded-[8px] text-xs font-semibold inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-colors cursor-pointer ${
                  parentKind === 'campaign'
                    ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/50'
                    : 'text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/50'
                }`}
                title={resolvedBackLabel}
                aria-label={resolvedBackLabel}
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>
                  {parentKind === 'campaign'
                    ? (lang === 'en' ? 'Campaign' : 'Chiến dịch')
                    : (lang === 'en' ? 'Project' : 'Dự án')}
                </span>
              </button>
            ) : onBack ? (
              <button
                type="button"
                onClick={handleBack}
                className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] -ml-2 rounded-[8px] grid place-items-center cursor-pointer transition-colors hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                title={resolvedBackLabel}
                aria-label={resolvedBackLabel}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : null}
            <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold tracking-wide border truncate ${
              parentKind === 'campaign'
                ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                : parentKind === 'project'
                ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800'
                : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
            }`}>{task?.task_ref || 'TASK'}</span>
          </div>
          <div className="grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={t('common.closeTaskDetail')}
              title={t('common.close')}
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] grid place-items-center p-2 rounded-[8px] hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        {task && <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-6 md:px-8 space-y-7">
<section>
            <div>
              <InlineDirectText
                value={task.title}
                canEdit={Boolean(canEdit && !readOnly)}
                title={canEdit && !readOnly ? (lang === 'en' ? 'Click to edit title (Enter = Save, Esc = Cancel)' : 'Bấm để sửa nhanh tiêu đề (Enter = Lưu, Esc = Hủy)') : task.title}
                className="text-2xl font-bold text-gray-900 dark:text-white leading-tight block w-full"
                inputClassName="text-2xl font-bold"
                onSave={(nextTitle) => applyQuickTaskPatch({ title: nextTitle }, lang === 'en' ? 'Title updated' : 'Đã cập nhật tiêu đề')}
              />
            </div>
            <div className="mt-4">
              <EntityActionBadges
                priority={task.priority || 'medium'}
                status={task.status || 'planning'}
                hideStatus={Boolean(task.workflow_phase_id)}
                allowClosingOverride={canOperateClosing}
                qaOnly={!canEdit && isTaskAssignee}
                onPriorityChange={canEdit && !readOnly ? handleTaskPriorityChange : undefined}
                onStatusChange={(canEdit || isTaskAssignee) && !readOnly && (canOperateClosing || !isRestrictedClosingStatus(task.status)) ? handleTaskStatusChange : undefined}
                canManage={canEdit && !readOnly}
                onEdit={canEdit && !readOnly ? () => {
                  const q = taskQuantity || String(Number((task as any)?.custom_fields?.base_quantity) || Number((task as any)?.custom_fields?.quantity) || Number((task as any)?.quantity) || '');
                  if (q) setEditTaskQuantity(q);
                  setEditingTask(v => !v);
                } : undefined}
                entityType="task"
                entityId={task?.id}
                entityName={task?.title}
                workspaceId={task?.workspace_id}
              >
                {(Number((task as any)?.custom_fields?.quantity) || Number((task as any)?.quantity) || totalChecklistQuantity || (Number(taskQuantity) || 0)) > 0 && (
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1 rounded-[6px] text-xs font-bold border border-emerald-400/60 dark:border-emerald-500/60 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/50 dark:to-teal-950/50 text-emerald-700 dark:text-emerald-300 shadow-2xs">
                    <span>{lang === 'en' ? 'Quantity' : 'Số lượng'}: {Number((task as any)?.custom_fields?.quantity) || Number((task as any)?.quantity) || totalChecklistQuantity || Number(taskQuantity)}</span>
                  </span>
                )}
                {Boolean(targetDepartmentName || (task as any).target_department_name) && (
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-semibold border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 shadow-2xs">
                    {lang === 'en' ? 'Department' : 'Phòng ban'}: {targetDepartmentName || (task as any).target_department_name}
                  </span>
                )}
              </EntityActionBadges>
            </div>
            {task.workflow_phase_id && (
              <div className="mt-4">
                <WorkflowStatusPicker
                  status={task.status}
                  stage={task.workflow_status}
                  allowClosingOverride={canOperateClosing}
                  qaOnly={!canEdit && isTaskAssignee}
                  disabled={!(canEdit || isTaskAssignee) || readOnly || (!canOperateClosing && (isRestrictedClosingStatus(task.status) || isRestrictedClosingStatus(task.workflow_status)))}
                  onChange={changePhaseTaskStatus}
                />
              </div>
            )}
          </section>
          {editingTask ? (
            <section className="space-y-4 rounded-[8px] border border-primary/20 bg-gray-50 p-4 dark:bg-[#071325]/50">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{lang === 'en' ? 'Task title' : 'Tiêu đề task'}
                <input value={editTitle} onChange={event => setEditTitle(event.target.value)} maxLength={500} className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{editAssigneeIds.length > 1 ? (lang === 'en' ? 'Assignees' : 'Người thực hiện') : t('common.assignee')}
                  <div className="mt-1.5">
                    <MultiSelect
                      options={assigneeOptions}
                      value={editAssigneeIds}
                      onChange={(ids: string[]) => {
                        setEditAssigneeIds(ids);
                        setEditAssigneeId(ids[0] || '');
                      }}
                      primaryValue={editAssigneeIds[0]}
                      onPrimaryChange={(primaryId: string) => {
                        setEditAssigneeIds([primaryId, ...editAssigneeIds.filter(id => id !== primaryId)]);
                        setEditAssigneeId(primaryId);
                      }}
                      placeholder={t('common.unassigned')}
                    />
                  </div>
                </label>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{t('common.priority')}
                  <select value={editPriority} onChange={event => setEditPriority(event.target.value)} className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                    <option value="low">{t('common.low')}</option><option value="medium">{t('common.medium')}</option><option value="high">{t('common.high')}</option><option value="urgent">{t('common.urgent')}</option>
                  </select>
                </label>
                <div className="tw-calendar-picker relative">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                    {lang === 'en' ? 'Start date' : 'Ngày bắt đầu'}
                  </label>
                  <input
                    type="text"
                    id={`task-edit-start-${task.id}`}
                    readOnly
                    onClick={(e) => {
                      if ((window as any).openCalendar) {
                        (window as any).openCalendar({
                          displayId: `task-edit-start-${task.id}`,
                          mode: 'single',
                          maxDate: editDueDate || undefined,
                        }, e);
                      }
                    }}
                    value={editStartDate ? displayDate(editStartDate).replace('—', '') : ''}
                    onChange={(e) => setEditStartDate(inputDate(e.target.value) || '')}
                    placeholder="dd/mm/yyyy"
                    className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
                <div className="tw-calendar-picker relative">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                    {t('common.dueDate')}
                  </label>
                  <input
                    type="text"
                    id={`task-edit-due-${task.id}`}
                    readOnly
                    onClick={(e) => {
                      if ((window as any).openCalendar) {
                        (window as any).openCalendar({
                          displayId: `task-edit-due-${task.id}`,
                          mode: 'single',
                          minDate: editStartDate || undefined,
                        }, e);
                      }
                    }}
                    value={editDueDate ? displayDate(editDueDate).replace('—', '') : ''}
                    onChange={(e) => setEditDueDate(inputDate(e.target.value) || '')}
                    placeholder="dd/mm/yyyy"
                    className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 sm:col-span-2">
                  {t('tasks.quantity')}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={checklistQuantity > 0 ? checklistQuantity : editTaskQuantity}
                    onChange={event => setEditTaskQuantity(event.target.value)}
                    disabled={checklistQuantity > 0}
                    placeholder="0"
                    className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-900 dark:text-white disabled:bg-gray-100 dark:disabled:bg-slate-800 disabled:text-gray-500"
                  />
                </label>
              </div>
              <div className="grid justify-end"><button type="button" disabled={saving || !editTitle.trim()} onClick={() => void saveTaskDetails()} className="inline-grid grid-flow-col auto-cols-max min-h-10 items-center gap-2 rounded-[8px] bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50 cursor-pointer"><Save className="h-4 w-4" />{saving ? (lang === 'en' ? 'Saving…' : 'Đang lưu…') : (lang === 'en' ? 'Save task' : 'Lưu task')}</button></div>
            </section>
          ) : (
            <section className="grid grid-cols-2 gap-4 bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-[12px] border border-slate-200/80 dark:border-slate-700/70">
              {(() => {
                const allAssigneeIds = Array.from(new Set([
                  ...(task.assignee_id ? [String(task.assignee_id)] : []),
                  ...(((task.custom_fields as any)?.assignee_ids as any[]) || []).map(String)
                ]));
                const userMap = new Map<string, any>();
                [...(mentionPeople || []), ...(assignablePeople || [])].forEach((p: any) => {
                  if (p && p.id != null) userMap.set(String(p.id), p);
                });
                let allAssignees = allAssigneeIds.map((id, idx) => {
                  const found = userMap.get(id);
                  if (found) return found;
                  if (idx === 0 && task.assignee) {
                    return typeof task.assignee === 'string'
                      ? { id, name: task.assignee, avatar_url: undefined }
                      : { id, name: task.assignee.name || `User #${id}`, avatar_url: task.assignee.avatar_url };
                  }
                  return { id, name: `User #${id}`, avatar_url: undefined };
                });
                if (allAssignees.length === 0 && task.assignee) {
                  const name = typeof task.assignee === 'string' ? task.assignee : (task.assignee.name || '');
                  const avatar = typeof task.assignee === 'object' ? task.assignee?.avatar_url : undefined;
                  if (name) {
                    allAssignees = [{ id: task.assignee_id || 'primary', name, avatar_url: avatar }];
                  }
                }
                const primaryAssignee = allAssignees[0];
                const coAssignees = allAssignees.slice(1);
                return (
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 grid grid-flow-col auto-cols-max items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                      <span>{allAssignees.length > 1 ? (lang === 'en' ? 'Assignees' : 'Người thực hiện') : t('common.assignee')}</span>
                    </p>
                    <button
                      ref={detailAssigneeRef}
                      type="button"
                      disabled={!canEdit || readOnly}
                      onClick={() => {
                        if (!canEdit || readOnly) return;
                        setDetailQuickEdit((v) => (v === 'assignee' ? null : 'assignee'));
                      }}
                      title={canEdit && !readOnly ? (lang === 'en' ? 'Click to change PIC / Sub-PIC' : 'Bấm để đổi PIC / Sub-PIC') : undefined}
                      className={`text-left rounded-[8px] p-1 -m-1 ${canEdit && !readOnly ? 'cursor-pointer hover:bg-blue-100/65 dark:hover:bg-sky-400/15 transition-colors' : 'cursor-default'}`}
                    >
                    {primaryAssignee ? (
                      <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                        {/* Avatar người thực hiện chính */}
                        <div
                          title={`${primaryAssignee.name || t('common.unassigned')} (${lang === 'en' ? 'Primary' : 'Chính'})`}
                          className="w-7 h-7 max-w-[28px] max-h-[28px] rounded-full border-2 border-blue-500 shadow-2xs hover:scale-105 transition-transform cursor-pointer overflow-hidden shrink-0 relative group"
                        >
                          <Avatar
                            name={primaryAssignee.name || t('common.unassigned')}
                            src={primaryAssignee.avatar_url || undefined}
                            className="w-full h-full text-[10px] rounded-full shrink-0"
                          />
                        </div>

                        {/* Avatar stack cho người làm chung (Co-PIC) */}
                        {coAssignees.length > 0 && (
                          <div className="inline-grid grid-flow-col auto-cols-max items-center -space-x-1.5 pl-0.5">
                            {coAssignees.slice(0, 4).map((sub: any, sIdx: number) => (
                              <div
                                key={sub.id || sIdx}
                                title={`${sub.name || `User #${sub.id}`} (${lang === 'en' ? 'Co-PIC' : 'Làm chung'})`}
                                className="w-6 h-6 max-w-[24px] max-h-[24px] rounded-full border-2 border-white dark:border-slate-800 shadow-2xs hover:scale-110 hover:z-10 transition-transform cursor-pointer overflow-hidden shrink-0"
                              >
                                <Avatar
                                  name={sub.name || `User #${sub.id}`}
                                  src={sub.avatar_url || undefined}
                                  className="w-full h-full text-[8px] rounded-full shrink-0"
                                />
                              </div>
                            ))}
                            {coAssignees.length > 4 && (
                              <span
                                title={coAssignees.slice(4).map((c: any) => c.name).join(', ')}
                                className="w-6 h-6 max-w-[24px] max-h-[24px] rounded-full border-2 border-white dark:border-slate-800 bg-slate-200 dark:bg-slate-700 text-[8.5px] font-bold text-slate-700 dark:text-slate-200 grid place-items-center shadow-2xs shrink-0"
                              >
                                +{coAssignees.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-flow-col auto-cols-max items-center gap-2 px-3 py-1.5 rounded-[6px] bg-slate-100/60 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400 dark:text-slate-500 italic">
                        <span>{t('common.unassigned')}</span>
                      </div>
                    )}
                    </button>
                    {detailQuickEdit === 'assignee' && (
                      <InlinePeoplePopover
                        key={`${task.id}-assignee`}
                        anchorRef={detailAssigneeRef}
                        title={t('common.assignee')}
                        multiple
                        showPrimarySubRoles
                        entityKind={parentKind === 'campaign' ? 'campaign' : 'project'}
                        people={(assignablePeople || mentionPeople || []).map((person: any) => ({
                          id: person.id,
                          name: person.name,
                          avatar_url: person.avatar_url,
                          departmentName: person.department?.name || person.departments?.name,
                        }))}
                        selectedIds={task.assignee_id ? [String(task.assignee_id)] : []}
                        subSelectedIds={allAssigneeIds.filter((id) => id !== String(task.assignee_id || ''))}
                        onSave={() => {}}
                        onSaveRoles={(picIds, subIds) => {
                          const primaryId = picIds[0] ? Number(picIds[0]) : null;
                          const combinedSubs = Array.from(
                            new Set([...picIds.slice(1), ...subIds].map(Number).filter((n) => Number.isFinite(n) && n !== primaryId))
                          );
                          const nextCustomFields = {
                            ...((task as any)?.custom_fields || {}),
                            assignee_ids: primaryId != null ? [primaryId, ...combinedSubs] : combinedSubs,
                          };
                          return applyQuickTaskPatch(
                            { assignee_id: primaryId, custom_fields: nextCustomFields },
                            lang === 'en' ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC'
                          );
                        }}
                        onClose={() => setDetailQuickEdit(null)}
                      />
                    )}
                  </div>
                );
              })()}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 grid grid-flow-col auto-cols-max items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  <span>{task.start_date ? t('common.timeline') : t('common.dueDate')}</span>
                </p>
                <button
                  ref={detailTimelineRef}
                  type="button"
                  disabled={!canEdit || readOnly}
                  onClick={() => {
                    if (!canEdit || readOnly) return;
                    setDetailQuickEdit((v) => (v === 'timeline' ? null : 'timeline'));
                  }}
                  title={canEdit && !readOnly ? (lang === 'en' ? 'Click to quick-edit dates' : 'Bấm để sửa nhanh ngày') : undefined}
                  className={`text-left rounded-[6px] px-1.5 py-0.5 -mx-1.5 ${canEdit && !readOnly ? 'cursor-pointer hover:bg-blue-100/65 dark:hover:bg-sky-400/15 transition-colors' : 'cursor-default'}`}
                >
                  {task.start_date ? (
                    <div className="text-sm inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                      <span className="font-normal text-gray-700 dark:text-gray-300">{displayDate(task.start_date)}</span>
                      <span className="text-gray-400">–</span>
                      <span className="font-bold text-red-600 dark:text-red-400">{task.due_date ? displayDate(task.due_date) : t('common.noDueDate')}</span>
                    </div>
                  ) : (
                    <b className="text-sm font-bold text-red-600 dark:text-red-400">{task.due_date ? displayDate(task.due_date) : t('common.noDueDate')}</b>
                  )}
                </button>
                {detailQuickEdit === 'timeline' && (
                  <InlineDatePopover
                    key={`${task.id}-timeline`}
                    anchorRef={detailTimelineRef}
                    startDate={task.start_date}
                    endDate={task.due_date}
                    mode={task.start_date ? 'range' : 'single'}
                    onSave={(nextStart, nextEnd) =>
                      applyQuickTaskPatch(
                        task.start_date ? { start_date: nextStart || null, due_date: nextEnd || null } : { due_date: nextEnd || null },
                        lang === 'en' ? 'Dates updated' : 'Đã cập nhật thời gian'
                      )
                    }
                    onClose={() => setDetailQuickEdit(null)}
                  />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">{t('tasks.col.projectCampaign')}</p>
                {(() => {
                  if (!parentKind || !parentTitle) {
                    return <b className="text-sm text-gray-400">{t('common.unlinked')}</b>;
                  }
                  const badgeTone = parentKind === 'campaign'
                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                    : 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800';
                  const hoverTone = parentKind === 'campaign'
                    ? 'hover:bg-amber-100/80 dark:hover:bg-amber-950/70 hover:border-amber-300 dark:hover:border-amber-700'
                    : 'hover:bg-violet-100/80 dark:hover:bg-violet-950/70 hover:border-violet-300 dark:hover:border-violet-700';
                  if (resolvedParentId) {
                    return (
                      <button
                        type="button"
                        onClick={openParentProjectOrCampaign}
                        title={parentTitle}
                        className={`inline-grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 max-w-full px-2.5 py-1 rounded-[6px] text-xs font-semibold border transition-colors cursor-pointer text-left ${badgeTone} ${hoverTone}`}
                      >
                        <span className="truncate">{parentTitle}</span>
                        <ChevronRight size={12} className="shrink-0 opacity-75" />
                      </button>
                    );
                  }
                  return (
                    <span className={`inline-block max-w-full truncate px-2.5 py-1 rounded-[6px] text-xs font-semibold border ${badgeTone}`}>
                      {parentTitle}
                    </span>
                  );
                })()}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">{t('common.department')}</p>
                <b className="text-sm text-slate-900 dark:text-slate-100">{task.department?.name || (task as any).department_name || targetDepartmentName || 'N/A'}</b>
              </div>
            </section>
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{displayDateTime(task.created_at)}</span>
            {task.created_at && task.updated_at && new Date(task.updated_at).getTime() > new Date(task.created_at).getTime() + 1000 && <span>· {lang === 'en' ? 'Edited' : 'Đã chỉnh sửa'}</span>}
          </p>

          {/* CHECKLIST / ĐẦU VIỆC */}
          <section className="space-y-3">
            {(() => {
              const total = checklistItems.length;
              const done = checklistItems.filter(i => i.completed).length;
              const open = total - done;
              return (
                <div className="grid grid-flow-col justify-between items-center mb-3">
                  <button
                    type="button"
                    onClick={() => setChecklistCollapsed(v => !v)}
                    className="grid grid-flow-col auto-cols-max items-center gap-2 font-bold text-sm text-gray-900 dark:text-white hover:text-primary transition-colors cursor-pointer select-none"
                    aria-expanded={!checklistCollapsed}
                    title={checklistCollapsed ? (lang === 'en' ? 'Expand subtasks' : 'Mở rộng subtask') : (lang === 'en' ? 'Collapse subtasks' : 'Thu gọn subtask')}
                  >
                    <ListTodo size={16} className="text-sky-600 dark:text-sky-400" />
                    <span>Subtask</span>
                    {done > 0 && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {done} {lang === 'en' ? 'completed' : 'hoàn thành'}
                      </span>
                    )}
                    {open > 0 && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        {open} {lang === 'en' ? 'in progress' : 'chưa hoàn thành'}
                      </span>
                    )}
                    <ChevronDown size={15} className={`text-gray-400 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${checklistCollapsed ? '-rotate-90' : ''}`} />
                  </button>
                </div>
              );
            })()}

            {!checklistCollapsed && (
              <>

            {/* Checklist Items List */}
            {checklistItems.length > 0 ? (
              <div className="space-y-2">
                {checklistItems.map(item => (
                  <div
                    key={item.id}
                    id={`checklist-item-${item.id}`}
                    onClick={() => {
                      if (editingItemId !== item.id && canAddChecklistItem && !readOnly) {
                        handleStartEditChecklistItem(item);
                      }
                    }}
                    className={
                      editingItemId === item.id
                        ? 'p-3 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071325]/50 transition-all space-y-2 text-sm min-w-0 overflow-hidden'
                        : `p-2.5 rounded-[8px] border transition-all grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 group group/task relative ${
                            canAddChecklistItem && !readOnly ? 'cursor-pointer' : ''
                          } ${
                            item.completed
                              ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/60'
                          }`
                    }
                  >
                    {/* Inline edit form if active */}
                    {editingItemId === item.id ? (
                      <div className="space-y-3 pt-1">
                        <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {lang === 'en' ? 'Subtask Title' : 'Tên subtask'} <span className="text-red-500">*</span>
                          <input
                            type="text"
                            value={editItemTitle}
                            onChange={(e) => setEditItemTitle(e.target.value)}
                            maxLength={500}
                            className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white outline-none focus:border-primary"
                            autoFocus
                          />
                        </label>
                        <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {lang === 'en' ? 'Description / Brief' : 'Mô tả / Brief nội dung'}
                          <textarea
                            value={editItemDescription}
                            onChange={(e) => setEditItemDescription(e.target.value)}
                            rows={2}
                            className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white outline-none focus:border-primary resize-none"
                          />
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                            {t('common.priority')}
                            <select
                              value={editItemPriority}
                              onChange={(e) => setEditItemPriority(e.target.value as any)}
                              className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white outline-none focus:border-primary lowercase cursor-pointer"
                            >
                              <option value="low">{t('common.low').toLowerCase()}</option>
                              <option value="medium">{t('common.medium').toLowerCase()}</option>
                              <option value="high">{t('common.high').toLowerCase()}</option>
                              <option value="urgent">{t('common.urgent').toLowerCase()}</option>
                            </select>
                          </label>
                          <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                            {t('tasks.quantity')}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={editItemQuantity}
                              onChange={(e) => setEditItemQuantity(e.target.value)}
                              placeholder="0"
                              className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white outline-none focus:border-primary"
                            />
                          </label>
                          <div className="tw-calendar-picker relative">
                            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                              {lang === 'en' ? 'Due date' : 'Hạn chót'}
                            </label>
                            <input
                              type="text"
                              id={`task-edit-item-due-${item.id}`}
                              readOnly
                              onClick={(e) => {
                                const parentDue = (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date)?.slice(0, 10);
                                if ((window as any).openCalendar) {
                                  (window as any).openCalendar({
                                    displayId: `task-edit-item-due-${item.id}`,
                                    mode: 'single',
                                    maxDate: parentDue || undefined,
                                  }, e);
                                }
                              }}
                              value={editItemDueDate ? displayDate(editItemDueDate).replace('—', '') : ''}
                              onChange={(e) => setEditItemDueDate(inputDate(e.target.value) || '')}
                              placeholder="dd/mm/yyyy"
                              className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                            />
                          </div>
                        </div>
                        {Boolean(editItemDueDate && (!task.due_date || editItemDueDate > task.due_date.slice(0, 10))) && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium leading-relaxed">
                            ⚡ {lang === 'en'
                              ? `This deadline extends beyond task deadline (${displayDate(task.due_date)}). Task deadline will be automatically extended to ${displayDate(editItemDueDate)}.`
                              : `Hạn chót này dài hơn hạn chót task (${displayDate(task.due_date)}). Hạn chót của task sẽ tự động được kéo dài đến ${displayDate(editItemDueDate)} khi lưu.`}
                          </p>
                        )}
                        <div className="grid grid-flow-col auto-cols-max justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleCancelEditChecklistItem}
                            className="px-3 py-1.5 text-xs rounded-[6px] text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={savingItem || !editItemTitle.trim()}
                            onClick={() => void handleSaveEditChecklistItem(item.id)}
                            className="px-3.5 py-1.5 text-xs font-semibold rounded-[6px] bg-[#002e6d] text-white hover:bg-[#002150] disabled:opacity-50 cursor-pointer shadow-sm"
                          >
                            {savingItem ? (lang === 'en' ? 'Saving…' : 'Đang lưu…') : (lang === 'en' ? 'Save' : 'Lưu')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Left: Checkbox + SL + Title (+ subtle single-line description) */}
                        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0 overflow-hidden">
                          <div onClick={(e) => e.stopPropagation()} className="inline-grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                            <input
                              type="checkbox"
                              disabled={readOnly || !canEdit}
                              checked={Boolean(item.completed)}
                              onChange={() => void handleToggleChecklistItem(item.id)}
                              className="rounded text-blue-600 focus:ring-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                              title={item.completed ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark complete' : 'Hoàn thành')}
                              aria-label={item.completed ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark complete' : 'Hoàn thành')}
                            />
                            {Boolean(item.quantity) && (
                              <span className="text-[11px] font-bold whitespace-nowrap text-emerald-600 dark:text-emerald-400 shrink-0">
                                SL: {item.quantity}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 grid gap-0.5">
                            <span className={`text-xs truncate min-w-0 max-w-full ${item.completed ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'}`} title={item.title}>
                              {item.title}
                            </span>
                            {item.description && (
                              <span className="text-[11px] text-gray-400 dark:text-slate-400 truncate min-w-0 max-w-full" title={item.description}>
                                {item.description}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Right: Priority + Due date + Hover Actions */}
                        <div onClick={(e) => e.stopPropagation()} className="grid grid-flow-col auto-cols-max items-center shrink-0 self-end sm:self-auto ml-6 sm:ml-0 gap-1.5">
                          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold capitalize select-none shrink-0 ${priorityClass((item.priority as any) || 'medium')}`}>
                              {t(`common.${item.priority || 'medium'}` as any)}
                            </span>
                            {item.due_date && (
                              <span className="hidden sm:grid grid-flow-col auto-cols-max items-center gap-0.5 text-[9px] text-gray-400 rounded-[5px] px-1 py-0.5">
                                <Calendar size={10} />
                                <span>{displayDate(item.due_date)}</span>
                              </span>
                            )}
                          </div>

                          {canAddChecklistItem && !readOnly && (
                            <div className="grid grid-flow-col auto-cols-max items-center overflow-hidden transition-all duration-300 ease-in-out shrink-0 max-w-0 opacity-0 pl-0 group-hover:max-w-[90px] group-hover:opacity-100 group-hover:pl-1.5 group-hover/task:max-w-[90px] group-hover/task:opacity-100 group-hover/task:pl-1.5 focus-within:max-w-[90px] focus-within:opacity-100 focus-within:pl-1.5">
                              <div className="grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleStartEditChecklistItem(item); }}
                                  title={lang === 'en' ? 'Edit item' : 'Chỉnh sửa'}
                                  aria-label={lang === 'en' ? 'Edit item' : 'Chỉnh sửa'}
                                  className="p-1 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer shrink-0"
                                >
                                  <Edit3 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); void handleDeleteChecklistItem(item.id); }}
                                  title={lang === 'en' ? 'Delete item' : 'Xóa'}
                                  aria-label={lang === 'en' ? 'Delete item' : 'Xóa'}
                                  className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer shrink-0"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              !showAddItemForm && (
                <div className="rounded-[8px] border border-dashed border-gray-200 dark:border-slate-700 p-3 text-center text-xs text-gray-400 dark:text-slate-500">
                  {lang === 'en'
                    ? 'No subtasks yet. Click "Add Subtask" to assign work.'
                    : 'Chưa có subtask nào. Bấm "Thêm Subtask" để giao thêm việc.'}
                </div>
              )
            )}

            {/* Trigger + morphing dropdown form matching ProjectCampaignDetailPanel.tsx */}
            {canAddChecklistItem && !readOnly && (
              <div className="grid grid-cols-1 mt-2">
                {!showAddItemForm && (
                  <button
                    type="button"
                    onClick={() => setShowAddItemForm(true)}
                    className="justify-self-start inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-primary dark:text-sky-300 rounded-[8px] border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-all cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>{lang === 'en' ? 'Add Subtask' : 'Thêm Subtask'}</span>
                  </button>
                )}

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    showAddItemForm ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="p-3.5 bg-gray-50 dark:bg-[#0a192f] rounded-[8px] border border-gray-200 dark:border-slate-700/80 space-y-3">
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                        {lang === 'en' ? 'Subtask Title' : 'Tên subtask'} <span className="text-red-500">*</span>
                        <input
                          type="text"
                          value={newItemTitle}
                          onChange={(e) => setNewItemTitle(e.target.value)}
                          placeholder={lang === 'en' ? 'Enter subtask title...' : 'Nhập tên subtask cần giao...'}
                          maxLength={500}
                          className="mt-1 w-full rounded-[8px] border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-[#071325] px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:outline-none focus:ring-0 focus:border-[#002e6d] dark:focus:border-primary/60"
                        />
                      </label>

                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {lang === 'en' ? 'Description / Brief' : 'Mô tả / Brief nội dung'}
                  <textarea
                    value={newItemDescription}
                    onChange={(e) => setNewItemDescription(e.target.value)}
                    placeholder={lang === 'en' ? 'Brief description or requirements...' : 'Mô tả tóm tắt nội dung yêu cầu...'}
                    rows={2}
                    className="mt-1 w-full rounded-[8px] border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-[#071325] px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:outline-none focus:ring-0 focus:border-[#002e6d] dark:focus:border-primary/60 resize-none"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                    {t('common.priority')}
                    <select
                      value={newItemPriority}
                      onChange={(e) => setNewItemPriority(e.target.value as any)}
                      className="mt-1 w-full rounded-[8px] border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-[#071325] px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:outline-none focus:ring-0 focus:border-[#002e6d] dark:focus:border-primary/60 lowercase cursor-pointer"
                    >
                      <option value="low">{t('common.low').toLowerCase()}</option>
                      <option value="medium">{t('common.medium').toLowerCase()}</option>
                      <option value="high">{t('common.high').toLowerCase()}</option>
                      <option value="urgent">{t('common.urgent').toLowerCase()}</option>
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                    {t('tasks.quantity')}
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={newItemQuantity}
                      onChange={(e) => setNewItemQuantity(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-[8px] border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-[#071325] px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:outline-none focus:ring-0 focus:border-[#002e6d] dark:focus:border-primary/60"
                    />
                  </label>

                  <div className="tw-calendar-picker relative">
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      {lang === 'en' ? 'Due date' : 'Hạn chót'}
                    </label>
                    <input
                      type="text"
                      id={`task-new-item-due-${task.id}`}
                      readOnly
                      onClick={(e) => {
                        const parentDue = (task.project?.due_date || task.campaign?.due_date || task.campaign?.end_date)?.slice(0, 10);
                        if ((window as any).openCalendar) {
                          (window as any).openCalendar({
                            displayId: `task-new-item-due-${task.id}`,
                            mode: 'single',
                            maxDate: parentDue || undefined,
                          }, e);
                        }
                      }}
                      value={newItemDueDate ? displayDate(newItemDueDate).replace('—', '') : ''}
                      onChange={(e) => setNewItemDueDate(inputDate(e.target.value) || '')}
                      placeholder="dd/mm/yyyy"
                      className="w-full rounded-[8px] border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-[#071325] px-3 py-2 text-sm text-gray-900 dark:text-white cursor-pointer shadow-sm outline-none focus:outline-none focus:ring-0 focus:border-[#002e6d] dark:focus:border-primary/60"
                    />
                  </div>
                </div>

                {Boolean(newItemDueDate && (!task.due_date || newItemDueDate > task.due_date.slice(0, 10))) && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium leading-relaxed">
                    ⚡ {lang === 'en'
                      ? `This deadline extends beyond task deadline (${displayDate(task.due_date)}). Task deadline will be automatically extended to ${displayDate(newItemDueDate)}.`
                      : `Hạn chót này dài hơn hạn chót task (${displayDate(task.due_date)}). Hạn chót của task sẽ tự động được kéo dài đến ${displayDate(newItemDueDate)} khi lưu.`}
                  </p>
                )}

                <div className="grid grid-flow-col auto-cols-max justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddItemForm(false);
                      setNewItemTitle('');
                      setNewItemDescription('');
                      setNewItemPriority('medium');
                      setNewItemQuantity('');
                      setNewItemDueDate('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-[6px] bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 cursor-pointer transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={addingItem || !newItemTitle.trim()}
                    onClick={() => void handleAddChecklistItem()}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-[6px] bg-[#002e6d] text-white hover:bg-[#002150] disabled:opacity-50 cursor-pointer shadow-sm transition-colors"
                  >
                    {addingItem ? (lang === 'en' ? 'Adding…' : 'Đang thêm…') : (lang === 'en' ? 'Add' : 'Thêm')}
                  </button>
                </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
              </>
            )}
          </section>
          <section>
            <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-2">
              <p className="text-sm font-bold grid grid-flow-col auto-cols-max items-center gap-2">
                <AlignLeft className="w-4 h-4" />
                <span>{t('common.description')}</span>
              </p>
              {canEdit && !readOnly && !editingDescription && (
                <button
                  type="button"
                  onClick={() => setEditingDescription(true)}
                  className="p-1 rounded-[6px] text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800/60 transition-colors border-0 shadow-none grid place-items-center cursor-pointer"
                  title={lang === 'en' ? 'Edit description' : 'Chỉnh sửa mô tả'}
                  aria-label={lang === 'en' ? 'Edit description' : 'Chỉnh sửa mô tả'}
                >
                  <Edit3 size={14} />
                </button>
              )}
            </div>
            {editingDescription && !readOnly ? (
              <TaskDescriptionEditor
                value={description}
                onChange={setDescription}
                onSave={saveDescription}
                onCancel={() => {
                  setDescription(task.description || '');
                  setEditingDescription(false);
                }}
                saving={saving}
                placeholder={t('tasks.descPlaceholder')}
                autoFocus
              />
            ) : canEdit && !readOnly ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setEditingDescription(true)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditingDescription(true); } }}
                title={lang === 'en' ? 'Click to quick-edit description' : 'Bấm để sửa nhanh mô tả'}
                className="cursor-pointer rounded-[8px] p-1.5 -m-1.5 hover:bg-blue-100/45 dark:hover:bg-sky-400/10 transition-colors"
              >
                <TaskDescriptionViewer description={description} />
              </div>
            ) : (
              <TaskDescriptionViewer description={description} />
            )}
          </section>
          <EntityAttachmentsSection
            attachments={taskAttachments.attachments}
            loading={taskAttachments.loading}
            uploading={taskAttachments.uploading}
            canManage={canEdit && !readOnly}
            lang={lang}
            onUploadFiles={taskAttachments.uploadFiles}
            onRemoveAttachment={taskAttachments.removeAttachment}
          />
          <TaskComments key={`${profileId}:task:${task.id}`} target={{kind:'task',id:task.id}} people={mentionPeople} collaboratorIds={taskCollaborators} allowMobileEditing focusRequest={commentsFocusToken || commentFocus ? `${commentsFocusToken}:${commentFocus}` : undefined} onSent={async (_body,mentions) => { onTaskUpdated?.(); await notifyTaskParticipants(task, {id:profileId,name:profile?.name,department_id:profile?.department_id}, 'task_comment',mentions); }} onDeleted={() => { onTaskUpdated?.(); }}/>

        </div>}
      </div>
    </>
  );
  if (!embedded && typeof document !== 'undefined') {
    return createPortal(drawerNode, document.body);
  }
  return drawerNode;
};
