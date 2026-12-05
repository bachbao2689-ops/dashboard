import {useReadEntityNotifications} from '../../../hooks/useReadEntityNotifications';
import {useTaskDetailVisibility} from '../../../hooks/useTaskDetailVisibility';
import {useSmartDrawerOutsideClose} from '../../../hooks/useSmartDrawerOutsideClose';
import {hasCanonicalNotifications} from '../../../store/notificationStore';
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { workflowDateError } from '../../../lib/workflowCalendar';
import { TaskComments } from '../comments/TaskComments';
import { Avatar } from '../../common/Avatar';

import { AlignLeft, Calendar, Edit3, ImagePlus, User, X, Clock, Save, ListTodo, Trash2, Plus, ArrowLeft, ChevronDown, ChevronRight } from '../../common/icons';
import toast from 'react-hot-toast';
import {useMobileReadOnly} from '../../../hooks/useMobileReadOnly';
import { supabase } from '../../../services/supabase';
import { canCompleteTrackedTask, completeTrackedTask, updateTrackedTask } from '../../../services/workspaceTasks';
import { useEntityAttachments } from '../../../hooks/useEntityAttachments';
import { EntityAttachmentsSection } from '../../common/EntityAttachmentsSection';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover } from '../../common/QuickEditPopovers';
import { taskKey } from '../../../lib/taskTracking';
import { TaskDescriptionViewer } from '../tasks/TaskDescriptionViewer';
import { TaskDescriptionEditor } from '../tasks/TaskDescriptionEditor';
import { useTranslation } from '../../../i18n/translations';
import { canonicalWorkflowStatus, workflowStage, type WorkflowTaskStatus } from '../tasks/WorkflowStatusPicker';
import { logTaskActivity } from '../../../services/taskActivityLogger';
import { isGlobalManager, canCloseOrCancelTask, isRestrictedClosingStatus, type RoleProfile } from '../../../lib/roleScope';
import { workAssignmentPeople } from '../../../lib/workAccessScope';
import { displayDate as formatHubDate, displayDateTime, inputDate } from '../../../lib/workflowHub';
import { saveTaskDeliverables, computeDeliverableQuantity, fetchTaskDeliverableMeta } from '../../../lib/taskDeliverables';
import { priorityClass } from './projectPresentation';
import { EntityActionBadges } from './EntityActionBadges';
import { MultiSelect } from '../../common/MultiSelect';

type Person = { id: number; name: string; avatar_url?: string | null; departments?: { name?: string; id?: string | number } | null };
export interface SubtaskChecklistItem {
  id: string;
  title: string;
  description?: string | null;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  quantity?: number | null;
  completed: boolean;
  due_date?: string | null;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at?: string;
}

type Subtask = {
  id: string;
  title: string;
  status?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  assignee_id?: number | string | null;
  assignee?: { name?: string; avatar_url?: string | null } | null;
  workflow_status?: string | null;
  project_id?: string | number | null;
  campaign_id?: string | number | null;
  department_id?: string | number | null;
  priority?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};
type ParentDetails = { name: string; priority?: string | null; departmentId?: string | number | null; departmentName?: string | null; start_date?: string | null; due_date?: string | null; end_date?: string | null };
const workspaceId = '9000eae0-528c-47a2-b6f3-eba019d4edca';
const isDone = (status?: string | null) => ['done', 'complete', 'completed'].includes((status || '').toLowerCase());
const displayDate = (date?: string | null) => date ? formatHubDate(date) : '---';

interface SubtaskDetailPanelProps {
  embedded?: boolean;
  commentsFocusToken?: number;
  focusChecklistItemId?: string;
  entityType?: 'project_subtask' | 'campaign_subtask';
  assignablePeople?: Person[];
  parentName?: string;
  subtask: Subtask | null;
  profile: { id?: number; name?: string } | null;
  people: Person[];
  onClose: () => void;
  onBack?: () => void;
  onOpenParent?: (target: { kind: 'project' | 'campaign'; id: string; name?: string }) => void;
  backLabel?: string;
  onUpdated: (subtask?: Subtask) => void;
}

export const SubtaskDetailPanel: React.FC<SubtaskDetailPanelProps> = (props) => {
  const parent = (props.subtask as any)?.checklist_parent;
  const rawResolved = parent ? {...parent, id: parent.raw_id || parent.id} : props.subtask;
  const resolved = rawResolved && rawResolved.id
    ? { ...rawResolved, id: String(rawResolved.id).replace(/^(ps|cs)-/, '').split('::item:')[0] }
    : rawResolved;
  return <SubtaskDetailPanelContent {...props} subtask={resolved} focusChecklistItemId={(props.subtask as any)?.checklist_item_id || props.focusChecklistItemId} />;
};

const SubtaskDetailPanelContent: React.FC<SubtaskDetailPanelProps> = ({ subtask, profile, people, onClose, onBack, onOpenParent, backLabel, onUpdated, entityType = 'project_subtask', parentName, embedded = false, commentsFocusToken = 0, assignablePeople, focusChecklistItemId }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  useTaskDetailVisibility(Boolean(subtask));
  useReadEntityNotifications(entityType,subtask?.id,Boolean(subtask));
  const readOnly=useMobileReadOnly(false);
  const [parentDetails, setParentDetails] = useState<ParentDetails | null>(null);
  const [parentLoading, setParentLoading] = useState(false);

  const parentKind: 'project' | 'campaign' = entityType === 'campaign_subtask' ? 'campaign' : 'project';
  const rawParentId = parentKind === 'campaign'
    ? (subtask?.campaign_id || (subtask as any)?.campaign?.id)
    : (subtask?.project_id || (subtask as any)?.project?.id);
  const resolvedParentId = rawParentId != null && String(rawParentId).trim() !== '' ? String(rawParentId) : null;
  const parentTitle = parentDetails?.name || parentName || (parentKind === 'campaign' ? t('projects.col.campaign') : t('projects.col.project'));

  const openParentProjectOrCampaign = () => {
    if (!resolvedParentId) return;
    if (onOpenParent) {
      onOpenParent({ kind: parentKind, id: resolvedParentId, name: parentTitle });
      return;
    }
    navigate(
      parentKind === 'campaign'
        ? `/projects?campaign=${resolvedParentId}`
        : `/projects?project=${resolvedParentId}`,
      { state: { canGoBack: true } }
    );
  };

  const isDirectParentBack = Boolean(!onBack && resolvedParentId);
  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (resolvedParentId) {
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
  const [commentFocus, setCommentFocus] = useState(0);


  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftImageUrl, setDraftImageUrl] = useState('');
  const [width, setWidth] = useState(560);
  const [resizing, setResizing] = useState(false);
  
  useEffect(() => {
    if (!resizing) return;
    const move = (e: MouseEvent) => setWidth(Math.max(400, Math.min(window.innerWidth - e.clientX, 800)));
    const up = () => setResizing(false);
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [resizing]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [canCompleteTask, setCanCompleteTask] = useState(false);
  const [subtaskQuantity, setSubtaskQuantity] = useState<string>('');
  const [editSubtaskQuantity, setEditSubtaskQuantity] = useState<string>('');
  const [targetDepartmentId, setTargetDepartmentId] = useState<string | null>(null);
  const [targetDepartmentName, setTargetDepartmentName] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>([]);
  const [editStartDate, setEditStartDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editStatus, setEditStatus] = useState<WorkflowTaskStatus>('planned');
  const [checklistItems, setChecklistItems] = useState<SubtaskChecklistItem[]>([]);
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const focusChecklistReady = Boolean(focusChecklistItemId && checklistItems.some(item => item.id === focusChecklistItemId));
  useEffect(() => {
    if (!focusChecklistItemId || !focusChecklistReady) return;
    const frame=requestAnimationFrame(() => document.getElementById(`checklist-item-${focusChecklistItemId}`)?.scrollIntoView({block:'center'}));
    return () => cancelAnimationFrame(frame);
  }, [focusChecklistItemId, focusChecklistReady]);
  const checklistQuantity = checklistItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
  const totalChecklistQuantity = (Number(subtaskQuantity) || 0) + checklistQuantity;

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
  const [currentUpdatedAt, setCurrentUpdatedAt] = useState<string | null | undefined>(subtask?.updated_at);

  useEffect(() => {
    let active = true;
    setCanEdit(false);
    setEditing(false);
    if (subtask?.id && profile?.id) {
      const kind = entityType === 'project_subtask' ? 'project' : 'campaign';
      void supabase.rpc('workflow_old_task_access', { k: kind, tid: subtask.id, editing: true })
        .then(({ data }) => { if (active) setCanEdit(data === true); });
    }
    return () => { active = false; };
  }, [subtask?.id, entityType, profile?.id]);

  useEffect(() => {
    let active = true;
    setCanCompleteTask(false);
    if (subtask?.id && profile?.id) {
      void canCompleteTrackedTask(taskKey(entityType, subtask.id))
        .then(value => { if (active) setCanCompleteTask(value); })
        .catch(() => { if (active) setCanCompleteTask(false); });
    }
    return () => { active = false; };
  }, [subtask?.id, entityType, profile?.id]);

  useEffect(() => {
    const parentId = entityType === 'campaign_subtask' ? subtask?.campaign_id : subtask?.project_id;
    if (!parentId) { setParentDetails(null); setParentLoading(false); return; }
    let active = true;
    setParentDetails(null);
    setParentLoading(true);
    const loadParent = async () => {
      const { data: parent, error } = await (entityType === 'project_subtask'
        ? supabase.from('projects').select('name,priority,department_id,start_date,due_date').eq('id', parentId).maybeSingle()
        : supabase.from('campaigns').select('name,department_id,start_date,end_date').eq('id', parentId).maybeSingle());
      if (!active) return;
      if (error || !parent) {
        if (error) console.warn('Could not load subtask parent', error.message);
        setParentLoading(false);
        return;
      }
      let departmentName: string | null = null;
      if (parent.department_id) {
        const { data: department, error: departmentError } = await supabase.from('departments').select('name').eq('id', parent.department_id).maybeSingle();
        if (departmentError) console.warn('Could not load parent department', departmentError.message);
        departmentName = department?.name || null;
      }
      if (active) {
        setParentDetails({ name: parent.name, priority: 'priority' in parent ? parent.priority as string : null, departmentId: parent.department_id, departmentName, start_date: (parent as any).start_date || null, due_date: (parent as any).due_date || (parent as any).end_date || null, end_date: (parent as any).end_date || null });
        setParentLoading(false);
      }
    };
    void loadParent();
    return () => { active = false; };
  }, [subtask?.id, subtask?.project_id, subtask?.campaign_id, entityType]);

  const [subtaskCollaborators, setSubtaskCollaborators] = useState<(string | number)[]>([]);
  useEffect(() => {
    let active = true;
    const parentId = entityType === 'campaign_subtask' ? subtask?.campaign_id : subtask?.project_id;
    const ids = new Set<string | number>();
    if (subtask?.assignee_id) ids.add(subtask.assignee_id);

    if (parentId) {
      const table = entityType === 'campaign_subtask' ? 'campaign_subtasks' : 'project_subtasks';
      const parentKey = entityType === 'campaign_subtask' ? 'campaign_id' : 'project_id';
      supabase
        .from(table)
        .select('assignee_id')
        .eq(parentKey, parentId)
        .neq('status', 'deleted')
        .then(({ data }) => {
          if (!active) return;
          (data || []).forEach(r => {
            if (r.assignee_id) ids.add(r.assignee_id);
          });
          setSubtaskCollaborators(Array.from(ids));
        });
    } else {
      setSubtaskCollaborators(Array.from(ids));
    }
    return () => {
      active = false;
    };
  }, [subtask?.id, subtask?.assignee_id, subtask?.project_id, subtask?.campaign_id, entityType]);


  const subtaskId = subtask?.id;
  const reload = useCallback(async () => {
    if (!subtaskId) return;
    const meta = await fetchTaskDeliverableMeta(entityType, subtaskId, true);
    const details = meta || {};
    const loadedChecklist = meta?.checklist_items || [];
    const rawFallback = Number((subtask as any)?.custom_fields?.base_quantity)
      || Number((subtask as any)?.custom_fields?.quantity)
      || Number((subtask as any)?.quantity)
      || 0;
    const baseQuantity = computeDeliverableQuantity(
      meta?.base_quantity != null || meta?.quantity != null
        ? meta
        : { quantity: rawFallback, base_quantity: rawFallback, checklist_items: meta?.checklist_items }
    ).baseQuantity;
    const rawBase = baseQuantity > 0 ? String(baseQuantity) : '';
    setSubtaskQuantity(rawBase);
    setEditSubtaskQuantity(rawBase);

    setDescription(details.description || meta?.description || '');
    setImageUrl(details.image_url || meta?.image_url || '');
    setTargetDepartmentId(meta?.target_department_id || details.target_department_id || null);
    setTargetDepartmentName(meta?.target_department_name || details.target_department_name || null);
    setChecklistItems(loadedChecklist);
  }, [subtaskId, entityType, (subtask as any)?.quantity]);

  useEffect(() => {
    setCommentFocus(0);
    setEditing(false);
    setEditingTask(false);
    setEditTitle(subtask?.title || '');
    const initialAssigneeIds: string[] = [];
    if (subtask?.assignee_id != null && subtask.assignee_id !== '') {
      initialAssigneeIds.push(String(subtask.assignee_id));
    }
    const extraIds = Array.isArray((subtask as any)?.custom_fields?.assignee_ids)
      ? (subtask as any).custom_fields.assignee_ids
      : (Array.isArray((subtask as any)?.custom_fields?.assignees) ? (subtask as any).custom_fields.assignees : []);
    extraIds.forEach((id: any) => {
      const sId = String(id);
      if (sId && !initialAssigneeIds.includes(sId)) {
        initialAssigneeIds.push(sId);
      }
    });
    setEditAssigneeIds(initialAssigneeIds);
    setEditAssigneeId(initialAssigneeIds[0] || '');
    setEditStartDate(subtask?.start_date?.slice(0, 10) || '');
    setEditDueDate(subtask?.due_date?.slice(0, 10) || '');
    setEditStatus(workflowStage(subtask?.status, subtask?.workflow_status));
    const initialQ = Number((subtask as any)?.custom_fields?.base_quantity)
      || Number((subtask as any)?.custom_fields?.quantity)
      || Number((subtask as any)?.quantity)
      || 0;
    const initialQStr = initialQ > 0 ? String(initialQ) : '';
    setSubtaskQuantity(initialQStr);
    setEditSubtaskQuantity(initialQStr);
    setEditingItemId(null);
    setEditItemTitle('');
    setEditItemDescription('');
    setEditItemPriority('medium');
    setEditItemQuantity('');
    setEditItemDueDate('');
    setNewItemQuantity('');
    setCurrentUpdatedAt(subtask?.updated_at);
    void reload().catch(() => toast.error('Không thể đồng bộ thông tin công việc.'));
  }, [reload, subtask?.id, subtask?.title, subtask?.assignee_id, subtask?.start_date, subtask?.due_date, subtask?.status, subtask?.workflow_status]);

  const notifyMentionedPeople = async (_body: string, mentions: number[]) => {
    if (hasCanonicalNotifications() || !subtask || !profile?.id) return;
    const targets = people.filter(person => person.id !== profile.id && mentions.includes(person.id));
    if (!targets.length) return;
    await supabase.from('notifications').insert(targets.map(person => ({
      user_id: person.id,
      type: 'system',
      message: `${profile.name || 'Một thành viên'} đã nhắc bạn trong subtask: ${subtask.title}`,
      entity_type: entityType,
      entity_id: subtask.id
    })));
  };

  const saveDetails = async () => {
    if (readOnly||!canEdit||!subtask || !profile?.id) return;
    setSaving(true);
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: workspaceId,
      user_id: profile.id,
      action: 'details_updated',
      entity_type: entityType,
      entity_id: subtask.id,
      metadata: { description: draftDescription.trim(), image_url: draftImageUrl.trim() || null }
    });
    setSaving(false);
    if (error) return toast.error('Không thể lưu thông tin subtask');
    setDescription(draftDescription.trim());
    setImageUrl(draftImageUrl.trim());
    setEditing(false);
    toast.success('Đã lưu subtask');
  };

  const isCreator = Boolean(profile?.id && (subtask as any)?.created_by != null && String((subtask as any).created_by) === String(profile.id));
  const isAssignee = Boolean(profile?.id && subtask?.assignee_id && String(profile.id) === String(subtask.assignee_id));
  const canManage = canEdit || Boolean(profile && isGlobalManager(profile as RoleProfile)) || isCreator;
  const canAddSubtaskItem = canManage;
  const canOperateClosing = canCompleteTask || canCloseOrCancelTask(profile as RoleProfile, {
    isPhasePic: canCompleteTask,
    isCreator,
    isSubPicOnly: !canManage && isAssignee,
  });

  const handleAddChecklistItem = async () => {
    if (!newItemTitle.trim() || !subtask || !profile?.id) return;
    setAddingItem(true);
    try {
      const currentDue = (subtask.due_date || '').slice(0, 10);
      const itemDue = (newItemDueDate || '').slice(0, 10);
      const parentDue = (parentDetails?.due_date || parentDetails?.end_date) ? (parentDetails.due_date || parentDetails.end_date)!.slice(0, 10) : '';
      if (itemDue && parentDue && itemDue > parentDue) {
        toast.error(lang === 'en' ? 'Checklist item deadline cannot exceed project deadline.' : 'Hạn chót đầu việc không được vượt quá hạn chót của Project/Campaign cha.');
        return;
      }
      const extendsDeadline = Boolean(itemDue && (!currentDue || itemDue > currentDue));

      const numItemQ = Number(newItemQuantity);
      const newItem: SubtaskChecklistItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newItemTitle.trim(),
        description: newItemDescription.trim() || null,
        priority: newItemPriority,
        quantity: Number.isFinite(numItemQ) && numItemQ > 0 ? numItemQ : null,
        completed: false,
        due_date: itemDue || null,
        created_by: profile.id,
        created_by_name: profile.name || (lang === 'en' ? 'Member' : 'Thành viên'),
        created_at: new Date().toISOString(),
      };

      if (extendsDeadline) {
        const nowIso = new Date().toISOString();
        await updateTrackedTask(
          taskKey(entityType, subtask.id),
          { due_date: itemDue, updated_at: nowIso },
          currentUpdatedAt || subtask.updated_at
        );
        setCurrentUpdatedAt(nowIso);
        setEditDueDate(itemDue);
        onUpdated({ ...subtask, due_date: itemDue, updated_at: nowIso });

        void logTaskActivity({
          workspaceId,
          userId: profile.id,
          action: 'deadline_extended',
          entityType,
          entityId: subtask.id,
          oldValue: { due_date: subtask.due_date },
          newValue: { due_date: itemDue },
          metadata: {
            title: `${profile.name || 'Thành viên'} đã kéo dài hạn chót đến ${displayDate(itemDue)} (do giao thêm việc)`,
            reason: `Thêm việc phát sinh "${newItemTitle.trim()}" có hạn chót dài hơn`,
            old_due_date: subtask.due_date,
            new_due_date: itemDue,
            item_title: newItemTitle.trim(),
            actor_name: profile.name,
          },
        });
      }



      const nextItems = [...checklistItems, newItem];
      const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
      const baseQuantityValue = Number(subtaskQuantity) || null;
      const effectiveQuantity = (baseQuantityValue || 0) + nextChecklistQuantity;

      await saveTaskDeliverables(entityType, subtask.id, {
          description,
          image_url: imageUrl || null,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profile.id, workspaceId, checklistItems);

      void logTaskActivity({
        workspaceId,
        userId: profile.id,
        action: 'subtask_item_added',
        entityType,
        entityId: subtask.id,
        metadata: {
          title: `${profile.name || (lang === 'en' ? 'Member' : 'Thành viên')} ${lang === 'en' ? 'added checklist item' : 'đã thêm đầu việc'}: ${newItemTitle.trim()}`,
          item_title: newItemTitle.trim(),
          description: newItemDescription.trim() || null,
          priority: newItemPriority,
          due_date: itemDue || null,
          actor_name: profile.name,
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
        onUpdated?.();
      }
      toast.success(extendsDeadline ? (lang === 'en' ? 'Added checklist item and extended subtask due date' : 'Đã thêm đầu việc và kéo dài hạn chót subtask') : (lang === 'en' ? 'Added checklist item' : 'Đã thêm đầu việc'));
    } catch (err: any) {
      toast.error(err?.message || 'Không thể thêm đầu việc');
    } finally {
      setAddingItem(false);
    }
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    if (!subtask || !profile?.id) return;
    const targetItem = checklistItems.find(i => i.id === itemId);
    if (!targetItem) return;
    const nextCompleted = !targetItem.completed;
    const nextItems = checklistItems.map(i => i.id === itemId ? { ...i, completed: nextCompleted, completed_at: nextCompleted ? new Date().toISOString() : null } : i);
    const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
    const baseQuantityValue = Number(subtaskQuantity) || null;
    const effectiveQuantity = (baseQuantityValue || 0) + nextChecklistQuantity;

    setChecklistItems(nextItems);
    try {
      await saveTaskDeliverables(entityType, subtask.id, {
          description,
          image_url: imageUrl || null,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profile.id, workspaceId, checklistItems);

      void logTaskActivity({
        workspaceId,
        userId: profile.id,
        action: 'subtask_item_toggled',
        entityType,
        entityId: subtask.id,
        metadata: {
          title: `${profile.name || 'Thành viên'} đã đánh dấu ${nextCompleted ? 'hoàn thành' : 'chưa hoàn thành'} đầu việc: ${targetItem.title}`,
          item_title: targetItem.title,
          completed: nextCompleted,
          actor_name: profile.name,
        },
      });
      onUpdated?.();
    } catch (err) {
      setChecklistItems(checklistItems);
      toast.error((err as any)?.message || 'Không thể lưu đầu việc');
      void reload().catch(() => {});
    }
  };

  const handleDeleteChecklistItem = async (itemId: string) => {
    if (!subtask || !profile?.id) return;
    const targetItem = checklistItems.find(i => i.id === itemId);
    if (!targetItem) return;
    const nextItems = checklistItems.filter(i => i.id !== itemId);
    const nextChecklistQuantity = nextItems.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
    const baseQuantityValue = Number(subtaskQuantity) || null;
    const effectiveQuantity = (baseQuantityValue || 0) + nextChecklistQuantity;

    setChecklistItems(nextItems);
    try {
      await saveTaskDeliverables(entityType, subtask.id, {
          description,
          image_url: imageUrl || null,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profile.id, workspaceId, checklistItems);

      void logTaskActivity({
        workspaceId,
        userId: profile.id,
        action: 'subtask_item_deleted',
        entityType,
        entityId: subtask.id,
        metadata: {
          title: `${profile.name || 'Thành viên'} đã xóa đầu việc: ${targetItem.title}`,
          item_title: targetItem.title,
          actor_name: profile.name,
        },
      });
      onUpdated?.();
    } catch (err) {
      setChecklistItems(checklistItems);
      toast.error((err as any)?.message || 'Không thể lưu đầu việc');
      void reload().catch(() => {});
    }
  };

  const handleStartEditChecklistItem = (item: SubtaskChecklistItem) => {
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
    if (!editItemTitle.trim() || !subtask || !profile?.id) return;
    setSavingItem(true);
    try {
      const currentDue = (subtask.due_date || '').slice(0, 10);
      const itemDue = (editItemDueDate || '').slice(0, 10);
      const parentDue = (parentDetails?.due_date || parentDetails?.end_date) ? (parentDetails.due_date || parentDetails.end_date)!.slice(0, 10) : '';
      if (itemDue && parentDue && itemDue > parentDue) {
        toast.error(lang === 'en' ? 'Checklist item deadline cannot exceed project deadline.' : 'Hạn chót đầu việc không được vượt quá hạn chót của Project/Campaign cha.');
        return;
      }
      const extendsDeadline = Boolean(itemDue && (!currentDue || itemDue > currentDue));

      if (extendsDeadline) {
        const nowIso = new Date().toISOString();
        await updateTrackedTask(
          taskKey(entityType, subtask.id),
          { due_date: itemDue, updated_at: nowIso },
          currentUpdatedAt || subtask.updated_at
        );
        setCurrentUpdatedAt(nowIso);
        setEditDueDate(itemDue);
        onUpdated({ ...subtask, due_date: itemDue, updated_at: nowIso });

        void logTaskActivity({
          workspaceId,
          userId: profile.id,
          action: 'deadline_extended',
          entityType,
          entityId: subtask.id,
          oldValue: { due_date: subtask.due_date },
          newValue: { due_date: itemDue },
          metadata: {
            title: `${profile.name || 'Thành viên'} đã kéo dài hạn chót đến ${displayDate(itemDue)} (do cập nhật đầu việc)`,
            reason: `Cập nhật đầu việc "${editItemTitle.trim()}" có hạn chót dài hơn`,
            old_due_date: subtask.due_date,
            new_due_date: itemDue,
            item_title: editItemTitle.trim(),
            actor_name: profile.name,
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
      const baseQuantityValue = Number(subtaskQuantity) || null;
      const effectiveQuantity = (baseQuantityValue || 0) + nextChecklistQuantity;

      await saveTaskDeliverables(entityType, subtask.id, {
          description,
          image_url: imageUrl || null,
          checklist_items: nextItems,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
          is_internal_detail_sync: true,
        }, profile.id, workspaceId, checklistItems);

      void logTaskActivity({
        workspaceId,
        userId: profile.id,
        action: 'subtask_item_updated',
        entityType,
        entityId: subtask.id,
        metadata: {
          title: `${profile.name || (lang === 'en' ? 'Member' : 'Thành viên')} ${lang === 'en' ? 'updated checklist item' : 'đã cập nhật đầu việc'}: ${editItemTitle.trim()}`,
          item_title: editItemTitle.trim(),
          description: editItemDescription.trim() || null,
          priority: editItemPriority,
          due_date: itemDue || null,
          actor_name: profile.name,
        },
      });

      setChecklistItems(nextItems);
      handleCancelEditChecklistItem();
      if (!extendsDeadline) {
        onUpdated?.();
      }
      toast.success(extendsDeadline ? (lang === 'en' ? 'Updated item and extended subtask deadline' : 'Đã cập nhật đầu việc và kéo dài hạn chót subtask') : (lang === 'en' ? 'Updated checklist item' : 'Đã cập nhật đầu việc'));
    } catch (err: any) {
      toast.error(err?.message || 'Không thể cập nhật đầu việc');
    } finally {
      setSavingItem(false);
    }
  };

  const assigneeOptions = React.useMemo(() => {
    const targetDeptId = parentDetails?.departmentId != null
      ? String(parentDetails.departmentId)
      : (subtask?.department_id != null ? String(subtask.department_id) : undefined);
    const effectiveAssignablePeople = (assignablePeople && assignablePeople.length > 0)
      ? assignablePeople
      : workAssignmentPeople(profile, people, targetDeptId);
    const opts = (effectiveAssignablePeople || []).map((person: any) => {
      const deptName = person.departments?.name || person.department_name || person.department?.name || '';
      return {
        value: String(person.id),
        label: deptName ? `${person.name} (${deptName})` : person.name,
      };
    });
    if (subtask?.assignee_id != null && subtask.assignee?.name && !opts.some((o: any) => o.value === String(subtask.assignee_id))) {
      opts.unshift({
        value: String(subtask.assignee_id),
        label: subtask.assignee.name,
      });
    }
    return opts;
  }, [parentDetails?.departmentId, subtask?.department_id, subtask?.assignee_id, subtask?.assignee?.name, assignablePeople, profile, people]);

  const saveTaskFields = async () => {
    if (readOnly || !canEdit || !subtask || !editTitle.trim()) return;
    const bounds = {
      start: parentDetails?.start_date ? parentDetails.start_date.slice(0, 10) : '',
      due: (parentDetails?.due_date || parentDetails?.end_date) ? (parentDetails.due_date || parentDetails.end_date)!.slice(0, 10) : '',
    };
    const dateErr = workflowDateError(editStartDate, editDueDate, bounds);
    if (dateErr === 'order') {
      toast.error(lang === 'en' ? 'Start date must be before the due date.' : 'Ngày bắt đầu phải trước hạn chót.');
      return;
    }
    if (dateErr) {
      toast.error(lang === 'en' ? 'Subtask dates must fit Project/Campaign calendar bounds.' : 'Lịch subtask phải nằm trong khoảng thời gian của Project/Campaign cha.');
      return;
    }
    const currentStage = workflowStage(subtask.status, (subtask as any).workflow_status);
    if (!canOperateClosing && editStatus !== currentStage && (isRestrictedClosingStatus(editStatus) || isRestrictedClosingStatus(canonicalWorkflowStatus[editStatus]))) {
      toast.error(lang === 'en' ? 'Only Admin, Manager, Leader, or Phase PIC can set Completed or Canceled.' : 'Chỉ Admin, Manager, Leader hoặc PIC Phase mới được thao tác trạng thái Completed / Canceled.');
      return;
    }
    setSaving(true);
    const nowIso = new Date().toISOString();
    const primaryAssigneeId = editAssigneeIds.length > 0 ? Number(editAssigneeIds[0]) : (editAssigneeId ? Number(editAssigneeId) : null);
    const assigneeIdsNum = editAssigneeIds.map(Number).filter(n => Number.isFinite(n) && n > 0);
    const numQ = Number(editSubtaskQuantity);
    const baseQuantityValue = Number.isFinite(numQ) && numQ > 0 ? numQ : null;
    const effectiveQuantity = (baseQuantityValue || 0) + checklistQuantity;

    const updatedCustomFields = {
      ...((subtask as any)?.custom_fields || {}),
      assignee_ids: assigneeIdsNum,
      quantity: effectiveQuantity,
      base_quantity: baseQuantityValue,
    };
    const values: any = {
      title: editTitle.trim(),
      assignee_id: primaryAssigneeId,
      custom_fields: updatedCustomFields,
      start_date: editStartDate || null,
      due_date: editDueDate || null,
      workflow_status: editStatus,
      status: canonicalWorkflowStatus[editStatus],
      updated_at: nowIso,
    };
    try {
      const mutation = await updateTrackedTask(taskKey(entityType, subtask.id), values, currentUpdatedAt || subtask.updated_at, { isPhasePic: canCompleteTask });
      setCurrentUpdatedAt(mutation?.updated_at || nowIso);
      const assignee = (assignablePeople || []).find(person => String(person.id) === editAssigneeId)
        || people.find(person => String(person.id) === editAssigneeId);

      const actorName = profile?.name || 'Thành viên';
      if (editTitle.trim() !== (subtask.title || '').trim()) {
        void logTaskActivity({
          workspaceId,
          userId: profile?.id,
          action: 'task_updated',
          entityType,
          entityId: subtask.id,
          oldValue: { title: subtask.title },
          newValue: { title: editTitle.trim() },
          metadata: {
            field: 'title',
            title: `${actorName} đã đổi tiêu đề: "${subtask.title}" → "${editTitle.trim()}"`,
            actor_name: actorName,
          },
        });
      }
      const oldDue = (subtask.due_date || '').slice(0, 10);
      const newDue = (editDueDate || '').slice(0, 10);
      if (newDue !== oldDue) {
        void logTaskActivity({
          workspaceId,
          userId: profile?.id,
          action: 'task_updated',
          entityType,
          entityId: subtask.id,
          oldValue: { due_date: subtask.due_date },
          newValue: { due_date: editDueDate || null },
          metadata: {
            field: 'due_date',
            title: `${actorName} đã đổi hạn chót: ${displayDate(oldDue)} → ${displayDate(newDue)}`,
            actor_name: actorName,
          },
        });
      }
      const oldStart = (subtask.start_date || '').slice(0, 10);
      const newStart = (editStartDate || '').slice(0, 10);
      if (newStart !== oldStart) {
        void logTaskActivity({
          workspaceId,
          userId: profile?.id,
          action: 'task_updated',
          entityType,
          entityId: subtask.id,
          oldValue: { start_date: subtask.start_date },
          newValue: { start_date: editStartDate || null },
          metadata: {
            field: 'start_date',
            title: `${actorName} đã đổi ngày bắt đầu: ${displayDate(oldStart)} → ${displayDate(newStart)}`,
            actor_name: actorName,
          },
        });
      }
      const oldAssigneeId = subtask.assignee_id == null ? '' : String(subtask.assignee_id);
      if (editAssigneeId !== oldAssigneeId) {
        const oldName = subtask.assignee?.name || 'Chưa gán';
        const newPerson = (assignablePeople || []).find(p => String(p.id) === editAssigneeId) || people.find(p => String(p.id) === editAssigneeId);
        const newName = newPerson?.name || (editAssigneeId ? 'Thành viên' : 'Chưa gán');
        void logTaskActivity({
          workspaceId,
          userId: profile?.id,
          action: 'task_updated',
          entityType,
          entityId: subtask.id,
          oldValue: { assignee_id: subtask.assignee_id },
          newValue: { assignee_id: editAssigneeId ? Number(editAssigneeId) : null },
          metadata: {
            field: 'assignee',
            title: `${actorName} đã đổi người thực hiện: ${oldName} → ${newName}`,
            actor_name: actorName,
          },
        });
      }
      const oldStatus = workflowStage(subtask.status, subtask.workflow_status);
      if (editStatus !== oldStatus) {
        void logTaskActivity({
          workspaceId,
          userId: profile?.id,
          action: 'task_updated',
          entityType,
          entityId: subtask.id,
          oldValue: { status: oldStatus },
          newValue: { status: editStatus },
          metadata: {
            field: 'status',
            title: `${actorName} đã đổi trạng thái: ${oldStatus} → ${editStatus}`,
            actor_name: actorName,
          },
        });
      }

      await saveTaskDeliverables(
        entityType,
        subtask.id,
        {
          _notification_core_version: mutation?.updated_at,
          quantity: effectiveQuantity,
          base_quantity: baseQuantityValue,
            description,
          image_url: imageUrl || null,
          target_department_id: targetDepartmentId,
          target_department_name: targetDepartmentName,
        },
        profile?.id,
        workspaceId,
      );
      setSubtaskQuantity(baseQuantityValue != null ? String(baseQuantityValue) : '');
      setEditSubtaskQuantity(baseQuantityValue != null ? String(baseQuantityValue) : '');

      setEditingTask(false);
      onUpdated({
        ...subtask,
        ...values,
        assignee_id: primaryAssigneeId,
        custom_fields: updatedCustomFields,
        assignee: assignee ? { name: assignee.name, avatar_url: assignee.avatar_url } : null
      });
      toast.success(lang === 'en' ? 'Task updated' : 'Đã cập nhật task');
    } catch (error: any) {
      toast.error(error?.message || (lang === 'en' ? 'Could not save task' : 'Không thể lưu task'));
    } finally {
      setSaving(false);
    }
  };



  const complete = async () => {
    if (readOnly || !subtask || saving || isDone(subtask.status)) return;
    if (!canOperateClosing) {
      toast.error(lang === 'en' ? 'Only Admin, Manager, Leader, or Phase PIC can complete tasks.' : 'Chỉ Admin, Manager, Leader hoặc PIC Phase mới được thao tác trạng thái Hoàn thành.');
      return;
    }
    if (!canCompleteTask) return;
    setSaving(true);
    try {
      await completeTrackedTask(taskKey(entityType, subtask.id), { isPhasePic: canCompleteTask });
      onUpdated({ ...subtask, status: 'completed' });
      toast.success('Đã hoàn thành subtask');
    } catch (error: any) { toast.error(error.message || 'Không thể hoàn thành subtask'); }
    finally { setSaving(false); }
  };

  const subtaskAttachments = useEntityAttachments(entityType, subtask?.id ? String(subtask.id) : undefined, (subtask as any)?.attachment_url);
  const handleQuickUpdateSubtaskDetail = async (patch: Record<string, unknown>, successMsg: string) => {
    if (!subtask || !canManage || readOnly) return;
    setSaving(true);
    try {
      const mutation = await updateTrackedTask(
        taskKey(entityType, subtask.id),
        patch as any,
        currentUpdatedAt || subtask.updated_at,
        { isPhasePic: canCompleteTask }
      );
      if (mutation?.updated_at) setCurrentUpdatedAt(mutation.updated_at);
      onUpdated({ ...subtask, ...patch });
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || (lang === 'en' ? 'Failed to update subtask' : 'Không thể cập nhật subtask'));
    } finally {
      setSaving(false);
    }
  };
  const [detailQuickEdit, setDetailQuickEdit] = useState<null | 'assignee' | 'due_date'>(null);
  const detailAssigneeRef = useRef<HTMLButtonElement>(null);
  const detailDueRef = useRef<HTMLButtonElement>(null);

    const handlePriorityChange = async (newPriority: string) => {
    if (readOnly || !canManage || !subtask || saving) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    const values = { priority: newPriority, updated_at: nowIso };
    try {
      await updateTrackedTask(taskKey(entityType, subtask.id), values, currentUpdatedAt || subtask.updated_at);
      setCurrentUpdatedAt(nowIso);
      onUpdated({ ...subtask, ...values });
      toast.success(lang === 'en' ? 'Priority updated' : 'Đã cập nhật mức ưu tiên');
      const actorName = profile?.name || 'Thành viên';
      void logTaskActivity({
        workspaceId,
        userId: profile?.id,
        action: 'task_updated',
        entityType,
        entityId: subtask.id,
        oldValue: { priority: subtask.priority },
        newValue: { priority: newPriority },
        metadata: {
          field: 'priority',
          title: `${actorName} đã đổi mức ưu tiên: "${subtask.priority || 'medium'}" → "${newPriority}"`,
          actor_name: actorName,
        },
      });
    } catch (err: any) {
      toast.error(err.message || 'Lỗi cập nhật mức ưu tiên');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (readOnly || !canManage || !subtask || saving) return;
    if (!canOperateClosing && (isRestrictedClosingStatus(newStatus) || isRestrictedClosingStatus(subtask.status) || isRestrictedClosingStatus((subtask as any).workflow_status))) {
      toast.error(lang === 'en' ? 'Only Admin, Manager, Leader, or Phase PIC can set Completed or Canceled.' : 'Chỉ Admin, Manager, Leader hoặc PIC Phase mới được thao tác trạng thái Completed / Canceled.');
      return;
    }
    if (newStatus === 'completed') {
      if (!canCompleteTask) {
        toast.error(lang === 'en' ? 'Cannot complete: Checklist items are still open.' : 'Không thể hoàn thành: Vẫn còn đầu việc chưa xong.');
        return;
      }
      await complete();
      return;
    }
    setSaving(true);
    const nowIso = new Date().toISOString();
    const values = {
      status: newStatus,
      workflow_status: newStatus === 'active' ? 'in_progress' : newStatus,
      updated_at: nowIso,
    };
    try {
      await updateTrackedTask(taskKey(entityType, subtask.id), values, currentUpdatedAt || subtask.updated_at, { isPhasePic: canCompleteTask });
      setCurrentUpdatedAt(nowIso);
      onUpdated({ ...subtask, ...values });
      toast.success(lang === 'en' ? 'Status updated' : 'Đã cập nhật trạng thái');
      const actorName = profile?.name || 'Thành viên';
      void logTaskActivity({
        workspaceId,
        userId: profile?.id,
        action: 'task_updated',
        entityType,
        entityId: subtask.id,
        oldValue: { status: subtask.status },
        newValue: { status: newStatus },
        metadata: {
          field: 'status',
          title: `${actorName} đã đổi trạng thái: "${subtask.status || 'todo'}" → "${newStatus}"`,
          actor_name: actorName,
        },
      });
    } catch (err: any) {
      toast.error(err.message || 'Lỗi cập nhật trạng thái');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!subtask?.id) return;
    const channel = supabase.channel(`realtime-activity_log-${subtask?.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_log', filter: `entity_id=eq.${subtask?.id}` }, () => {
        void reload().catch(() => toast.error('Không thể đồng bộ thông tin công việc.'));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [subtask?.id, reload]);

  const panelRef = useRef<HTMLElement>(null);

  // Smart auto-close detail drawer: collapse only on empty space clicks; keep open when clicking interactive UI
  useSmartDrawerOutsideClose({
    isOpen: Boolean(subtask) && !embedded,
    disabled: resizing,
    drawerRef: panelRef,
    onClose,
  });

  if (!subtask) return null;
  const completed = isDone(subtask.status);
  const canComplete = canCompleteTask && canOperateClosing;
  const priority = subtask.priority || parentDetails?.priority || 'medium';

  return (
    <>
      {!embedded && <div
        data-drawer-backdrop="true"
        className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[85] xl:hidden backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />}
      <aside 
        ref={panelRef}
        data-task-detail={embedded ? undefined : 'true'}
        data-lg-tint={embedded ? undefined : (['done', 'completed', 'complete'].includes(String(subtask?.status || '').toLowerCase()) ? 'done' : 'task')}
        style={{ '--panel-width': `${width}px` } as React.CSSProperties} 
        className={embedded ? 'grid grid-rows-[auto_minmax(0,1fr)] h-full min-h-0 w-full bg-white dark:bg-[#0a192f]' : `dashboard-detail-drawer opacity-100 bg-white dark:bg-[#0a192f] shrink-0 w-full max-w-full xl:max-w-[calc(100vw-32px)] xl:w-[var(--panel-width)] xl:max-w-[min(var(--panel-width),50vw)] shadow-drawer-subtask border border-blue-500/20 z-[90] drawer-slide-in ${!resizing ? 'transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''}`}
      >
      {!embedded && <div onMouseDown={() => setResizing(true)} className="hidden xl:block absolute left-0 inset-y-0 w-2 -translate-x-1/2 cursor-col-resize z-10" />}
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
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg tracking-wide truncate ${
            entityType === 'campaign_subtask'
              ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
              : 'bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800'
          }`}>
            {entityType === 'campaign_subtask' ? 'Task in Campaign' : 'Task in Project'}
          </span>
        </div>
        <div className="grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] grid place-items-center p-2 rounded-[8px] hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-6 md:px-8 space-y-7">
        <section>
          <div>
            <InlineDirectText
              value={subtask.title || ''}
              canEdit={canManage && !readOnly}
              className="text-2xl font-bold text-gray-900 dark:text-white leading-tight break-words"
              inputClassName="text-2xl font-bold"
              onSave={(nextTitle) => handleQuickUpdateSubtaskDetail({ title: nextTitle }, lang === 'en' ? 'Subtask title updated' : 'Đã cập nhật tên công việc')}
            />
          </div>
          <div className="mt-4">
            <EntityActionBadges
              priority={priority}
              status={subtask.status || 'planning'}
              allowClosingOverride={canOperateClosing}
              qaOnly={!canManage && isAssignee}
              onPriorityChange={canManage && !readOnly ? handlePriorityChange : undefined}
              onStatusChange={(canManage || isAssignee) && !readOnly && (canOperateClosing || !isRestrictedClosingStatus(subtask.status)) ? handleStatusChange : undefined}
              canManage={canManage && !readOnly}
              onEdit={canManage && !readOnly ? () => setEditingTask(v => !v) : undefined}
              entityType={entityType}
              entityId={subtask?.id}
              entityName={subtask?.title}
              workspaceId={workspaceId}
            >
              {(Number((subtask as any)?.custom_fields?.quantity) || Number((subtask as any)?.quantity) || totalChecklistQuantity || 0) > 0 && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1 rounded-[6px] text-xs font-bold border border-emerald-400/60 dark:border-emerald-500/60 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/50 dark:to-teal-950/50 text-emerald-700 dark:text-emerald-300 shadow-2xs">
                  <span>{lang === 'en' ? 'Quantity' : 'Số lượng'}: {Number((subtask as any)?.custom_fields?.quantity) || Number((subtask as any)?.quantity) || totalChecklistQuantity}</span>
                </span>
              )}
              {Boolean(parentDetails?.departmentName) && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-semibold border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 shadow-2xs">
                  {lang === 'en' ? 'Department' : 'Phòng ban'}: {parentDetails?.departmentName}
                </span>
              )}
            </EntityActionBadges>
          </div>
        </section>
        
        {editingTask ? <section className="space-y-4 rounded-[8px] border border-primary/20 bg-gray-50 p-4 dark:bg-[#0a192f]/50">
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{lang === 'en' ? 'Task title' : 'Tiêu đề task'}
            <input value={editTitle} onChange={event => setEditTitle(event.target.value)} maxLength={500} className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-primary dark:border-slate-700 dark:bg-[#071325] dark:text-white" />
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
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{lang === 'en' ? 'Status' : 'Trạng thái'}
              <select
                value={editStatus}
                disabled={!canOperateClosing && isRestrictedClosingStatus(subtask.status)}
                onChange={event => {
                  const next = event.target.value as WorkflowTaskStatus;
                  if (!canOperateClosing && isRestrictedClosingStatus(next)) return;
                  setEditStatus(next);
                }}
                className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-[#071325] dark:text-white"
              >
                <option value="backlog">{lang === 'en' ? 'Backlog' : 'Chờ xử lý'}</option>
                <option value="planned">{lang === 'en' ? 'Planned' : 'Đã lên kế hoạch'}</option>
                <option value="scoping">{lang === 'en' ? 'Scoping' : 'Làm rõ phạm vi'}</option>
                <option value="in_progress">{lang === 'en' ? 'In progress' : 'Đang triển khai'}</option>
                <option value="in_qa">{lang === 'en' ? 'In review' : 'Rà soát & duyệt'}</option>
                <option value="completed" disabled={!canOperateClosing || (!canComplete && !completed)}>{t('common.completed')}</option>
                <option value="canceled" disabled={!canOperateClosing}>{lang === 'en' ? 'Canceled' : 'Đã hủy'}</option>
              </select>
            </label>
            <div className="tw-calendar-picker relative">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                {lang === 'en' ? 'Start date' : 'Ngày bắt đầu'}
              </label>
              <input
                type="text"
                id={`subtask-edit-start-${subtask.id}`}
                readOnly
                onClick={(e) => {
                  if ((window as any).openCalendar) {
                    (window as any).openCalendar({
                      displayId: `subtask-edit-start-${subtask.id}`,
                      mode: 'single',
                      maxDate: editDueDate || undefined,
                    }, e);
                  }
                }}
                value={editStartDate ? displayDate(editStartDate).replace('—', '') : ''}
                onChange={(e) => setEditStartDate(inputDate(e.target.value) || '')}
                placeholder="dd/mm/yyyy"
                className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
            </div>
            <div className="tw-calendar-picker relative">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                {t('common.dueDate')}
              </label>
              <input
                type="text"
                id={`subtask-edit-due-${subtask.id}`}
                readOnly
                onClick={(e) => {
                  if ((window as any).openCalendar) {
                    (window as any).openCalendar({
                      displayId: `subtask-edit-due-${subtask.id}`,
                      mode: 'single',
                      minDate: editStartDate || undefined,
                    }, e);
                  }
                }}
                value={editDueDate ? displayDate(editDueDate).replace('—', '') : ''}
                onChange={(e) => setEditDueDate(inputDate(e.target.value) || '')}
                placeholder="dd/mm/yyyy"
                className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
            </div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 sm:col-span-2">
              {t('tasks.quantity')}
              <input
                type="number"
                min="0"
                step="1"
                value={checklistQuantity > 0 ? checklistQuantity : editSubtaskQuantity}
                onChange={event => setEditSubtaskQuantity(event.target.value)}
                disabled={checklistQuantity > 0}
                placeholder="0"
                className="mt-1.5 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-primary dark:border-slate-700 dark:bg-[#071325] dark:text-white disabled:bg-gray-100 dark:disabled:bg-slate-800 disabled:text-gray-500"
              />
            </label>
          </div>
          <div className="grid justify-end"><button type="button" disabled={saving || !editTitle.trim()} onClick={() => void saveTaskFields()} className="inline-grid grid-flow-col auto-cols-max min-h-10 items-center gap-2 rounded-[8px] bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50 cursor-pointer"><Save className="h-4 w-4" />{saving ? (lang === 'en' ? 'Saving…' : 'Đang lưu…') : (lang === 'en' ? 'Save task' : 'Lưu task')}</button></div>
        </section> : (
          <section className="grid grid-cols-2 gap-4 bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-[12px] border border-slate-200/80 dark:border-slate-700/70">
            {(() => {
              const allAssigneeIds = Array.from(new Set([
                ...(subtask.assignee_id ? [String(subtask.assignee_id)] : []),
                ...((((subtask as any).custom_fields as any)?.assignee_ids as any[]) || []).map(String)
              ]));
              const userMap = new Map<string, any>();
              [...(people || []), ...(assignablePeople || [])].forEach((p: any) => {
                if (p && p.id != null) userMap.set(String(p.id), p);
              });
              let allAssignees = allAssigneeIds.map((id, idx) => {
                const found = userMap.get(id);
                if (found) return found;
                if (idx === 0 && subtask.assignee) {
                  return typeof subtask.assignee === 'string'
                    ? { id, name: subtask.assignee, avatar_url: undefined }
                    : { id, name: subtask.assignee.name || `User #${id}`, avatar_url: subtask.assignee.avatar_url };
                }
                return { id, name: `User #${id}`, avatar_url: undefined };
              });
              if (allAssignees.length === 0 && subtask.assignee) {
                const name = typeof subtask.assignee === 'string' ? subtask.assignee : (subtask.assignee.name || '');
                const avatar = typeof subtask.assignee === 'object' ? subtask.assignee?.avatar_url : undefined;
                if (name) {
                  allAssignees = [{ id: subtask.assignee_id || 'primary', name, avatar_url: avatar }];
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
                  {canManage && !readOnly ? (
                    <>
                      <button
                        ref={detailAssigneeRef}
                        type="button"
                        onClick={() => setDetailQuickEdit(detailQuickEdit === 'assignee' ? null : 'assignee')}
                        title={lang === 'en' ? 'Click to change assignee' : 'Bấm để đổi người thực hiện'}
                        className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 rounded-[8px] p-1 -m-1 hover:bg-blue-100/55 dark:hover:bg-sky-400/15 transition-colors cursor-pointer text-left"
                      >
                        {primaryAssignee ? (
                          <>
                            <div
                              title={`${primaryAssignee.name || t('common.unassigned')} (${lang === 'en' ? 'Primary' : 'Chính'})`}
                              className="w-7 h-7 max-w-[28px] max-h-[28px] rounded-full border-2 border-blue-500 shadow-2xs overflow-hidden shrink-0 relative group"
                            >
                              <Avatar
                                name={primaryAssignee.name || t('common.unassigned')}
                                src={primaryAssignee.avatar_url || undefined}
                                className="w-full h-full text-[10px] rounded-full shrink-0"
                              />
                            </div>
                            {coAssignees.length > 0 && (
                              <div className="inline-grid grid-flow-col auto-cols-max items-center -space-x-1.5 pl-0.5">
                                {coAssignees.slice(0, 4).map((sub: any, sIdx: number) => (
                                  <div
                                    key={sub.id || sIdx}
                                    title={`${sub.name || `User #${sub.id}`} (${lang === 'en' ? 'Co-PIC' : 'Làm chung'})`}
                                    className="w-6 h-6 max-w-[24px] max-h-[24px] rounded-full border-2 border-white dark:border-slate-800 shadow-2xs overflow-hidden shrink-0"
                                  >
                                    <Avatar
                                      name={sub.name || `User #${sub.id}`}
                                      src={sub.avatar_url || undefined}
                                      className="w-full h-full text-[8px] rounded-full shrink-0"
                                    />
                                  </div>
                                ))}
                                {coAssignees.length > 4 && (
                                  <span className="w-6 h-6 max-w-[24px] max-h-[24px] rounded-full border-2 border-white dark:border-slate-800 bg-slate-200 dark:bg-slate-700 text-[8.5px] font-bold text-slate-700 dark:text-slate-200 grid place-items-center shadow-2xs shrink-0">
                                    +{coAssignees.length - 4}
                                  </span>
                                )}
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="grid grid-flow-col auto-cols-max items-center gap-2 px-3 py-1.5 rounded-[6px] bg-slate-100/60 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400 dark:text-slate-500 italic">
                            <span>{t('common.unassigned')}</span>
                          </div>
                        )}
                      </button>
                      {detailQuickEdit === 'assignee' && (
                        <InlinePeoplePopover
                          anchorRef={detailAssigneeRef}
                          title={t('common.assignee')}
                          multiple
                          showPrimarySubRoles
                          people={assigneeOptions.map((person: any) => ({
                            id: person.value,
                            name: person.label,
                            avatar_url: person.avatarUrl,
                            departmentName: person.subtitle,
                          }))}
                          selectedIds={primaryAssignee?.id ? [String(primaryAssignee.id)] : []}
                          subSelectedIds={coAssignees.map((c: any) => String(c.id))}
                          onSave={() => {}}
                          onSaveRoles={async (picIds, subIds) => {
                            const nextPrimary = picIds[0] ? Number(picIds[0]) : null;
                            const allIds = Array.from(new Set([...picIds, ...subIds].map(String)));
                            const customFields = {
                              ...((subtask as any)?.custom_fields || {}),
                              assignee_ids: allIds.map((id) => Number(id)).filter(Boolean),
                            };
                            await handleQuickUpdateSubtaskDetail(
                              { assignee_id: nextPrimary, custom_fields: customFields },
                              lang === 'en' ? 'Assignee updated' : 'Đã cập nhật người thực hiện'
                            );
                          }}
                          onClose={() => setDetailQuickEdit(null)}
                        />
                      )}
                    </>
                  ) : primaryAssignee ? (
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
                </div>
              );
            })()}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 grid grid-flow-col auto-cols-max items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <span>{t('common.dueDate')}</span>
              </p>
              {canManage && !readOnly ? (
                <>
                  <button
                    ref={detailDueRef}
                    type="button"
                    onClick={() => setDetailQuickEdit(detailQuickEdit === 'due_date' ? null : 'due_date')}
                    title={lang === 'en' ? 'Click to edit due date' : 'Bấm để sửa hạn chót'}
                    className="rounded-[6px] px-1.5 py-0.5 -mx-1.5 hover:bg-blue-100/55 dark:hover:bg-sky-400/15 transition-colors cursor-pointer text-left"
                  >
                    <b className="text-sm font-bold text-red-600 dark:text-red-400">{subtask.due_date ? displayDate(subtask.due_date) : t('common.noDueDate')}</b>
                  </button>
                  {detailQuickEdit === 'due_date' && (
                    <InlineDatePopover
                      anchorRef={detailDueRef}
                      mode="single"
                      endDate={subtask.due_date || ''}
                      onSave={(_s, nextDue) =>
                        handleQuickUpdateSubtaskDetail(
                          { due_date: nextDue || null },
                          lang === 'en' ? 'Due date updated' : 'Đã cập nhật hạn chót'
                        )
                      }
                      onClose={() => setDetailQuickEdit(null)}
                    />
                  )}
                </>
              ) : (
                <b className="text-sm font-bold text-red-600 dark:text-red-400">{subtask.due_date ? displayDate(subtask.due_date) : t('common.noDueDate')}</b>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                {entityType === 'campaign_subtask' ? t('projects.col.campaign') : t('projects.col.project')}
              </p>
              {(() => {
                const badgeTone = parentKind === 'campaign'
                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                  : 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800';
                const hoverTone = parentKind === 'campaign'
                  ? 'hover:bg-amber-100/80 dark:hover:bg-amber-950/70 hover:border-amber-300 dark:hover:border-amber-700'
                  : 'hover:bg-violet-100/80 dark:hover:bg-violet-950/70 hover:border-violet-300 dark:hover:border-violet-700';

                if (resolvedParentId && !parentLoading) {
                  return (
                    <button
                      type="button"
                      onClick={openParentProjectOrCampaign}
                      title={parentTitle}
                      className={`inline-grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-semibold border max-w-full transition-colors cursor-pointer text-left ${badgeTone} ${hoverTone}`}
                    >
                      <span className="truncate">{parentTitle}</span>
                      <ChevronRight size={12} className="shrink-0 opacity-75" />
                    </button>
                  );
                }

                return (
                  <span className={`inline-grid grid-cols-[minmax(0,1fr)_auto] items-center px-2.5 py-1 rounded-[6px] text-xs font-semibold border max-w-full ${badgeTone} ${parentLoading ? 'h-4 w-24 animate-pulse' : ''}`}>
                    <span className="truncate">{parentLoading ? '' : parentTitle}</span>
                  </span>
                );
              })()}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                {t('common.department')}
              </p>
              <b className={`text-sm truncate block ${parentLoading ? 'inline-block h-4 w-24 animate-pulse rounded bg-gray-200 dark:bg-slate-700' : ''}`}>{parentLoading ? '' : parentDetails?.departmentName || t('common.unassigned')}</b>
            </div>
          </section>
        )}

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{displayDateTime(subtask.created_at)}</span>
          {subtask.created_at && subtask.updated_at && new Date(subtask.updated_at).getTime() > new Date(subtask.created_at).getTime() + 1000 && <span>· {lang === 'en' ? 'Edited' : 'Đã chỉnh sửa'}</span>}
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
                    if (editingItemId !== item.id && canAddSubtaskItem && !readOnly) {
                      handleStartEditChecklistItem(item);
                    }
                  }}
                  className={
                    editingItemId === item.id
                      ? 'p-3 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a192f]/50 transition-all space-y-2 text-sm min-w-0 overflow-hidden'
                      : `p-2.5 rounded-[8px] border transition-all grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 group group/task relative ${
                          canAddSubtaskItem && !readOnly ? 'cursor-pointer' : ''
                        } ${
                          focusChecklistItemId === item.id
                            ? 'ring-2 ring-violet-500 bg-violet-50/70 dark:bg-violet-950/40 border-violet-400 dark:border-violet-600 shadow-sm'
                            : item.completed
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
                          className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary"
                          autoFocus
                        />
                      </label>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                        {lang === 'en' ? 'Description / Brief' : 'Mô tả / Brief nội dung'}
                        <textarea
                          value={editItemDescription}
                          onChange={(e) => setEditItemDescription(e.target.value)}
                          rows={2}
                          className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary resize-none"
                        />
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                          {t('common.priority')}
                          <select
                            value={editItemPriority}
                            onChange={(e) => setEditItemPriority(e.target.value as any)}
                            className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary lowercase cursor-pointer"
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
                            className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary"
                          />
                        </label>
                        <div className="tw-calendar-picker relative">
                          <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                            {lang === 'en' ? 'Due date' : 'Hạn chót'}
                          </label>
                          <input
                            type="text"
                            id={`subtask-edit-item-due-${item.id}`}
                            readOnly
                            onClick={(e) => {
                              if ((window as any).openCalendar) {
                                (window as any).openCalendar({
                                  displayId: `subtask-edit-item-due-${item.id}`,
                                  mode: 'single',
                                  maxDate: (parentDetails?.due_date || parentDetails?.end_date) ? (parentDetails.due_date || parentDetails.end_date)!.slice(0, 10) : undefined,
                                }, e);
                              }
                            }}
                            value={editItemDueDate ? displayDate(editItemDueDate).replace('—', '') : ''}
                            onChange={(e) => setEditItemDueDate(inputDate(e.target.value) || '')}
                            placeholder="dd/mm/yyyy"
                            className="w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                          />
                        </div>
                      </div>
                      {Boolean(editItemDueDate && (!subtask.due_date || editItemDueDate > subtask.due_date.slice(0, 10))) && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium leading-relaxed">
                          ⚡ {lang === 'en'
                            ? `This deadline extends beyond subtask deadline (${displayDate(subtask.due_date)}). Subtask deadline will be automatically extended to ${displayDate(editItemDueDate)}.`
                            : `Hạn chót này dài hơn hạn chót subtask (${displayDate(subtask.due_date)}). Hạn chót của subtask sẽ tự động được kéo dài đến ${displayDate(editItemDueDate)} khi lưu.`}
                        </p>
                      )}
                      <div className="grid grid-flow-col auto-cols-max justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleCancelEditChecklistItem}
                          className="px-3 py-1.5 text-xs rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={savingItem || !editItemTitle.trim()}
                          onClick={() => void handleSaveEditChecklistItem(item.id)}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#002e6d] text-white hover:bg-[#002150] disabled:opacity-50 cursor-pointer shadow-sm"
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
                            disabled={readOnly || !canManage}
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
                          <span className={`px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold capitalize select-none shrink-0 ${priorityClass(item.priority || 'medium')}`}>
                            {t(`common.${item.priority || 'medium'}`)}
                          </span>
                          {item.due_date && (
                            <span className="hidden sm:grid grid-flow-col auto-cols-max items-center gap-0.5 text-[9px] text-gray-400 rounded-[5px] px-1 py-0.5">
                              <Calendar size={10} />
                              <span>{displayDate(item.due_date)}</span>
                            </span>
                          )}
                        </div>

                        {canAddSubtaskItem && !readOnly && (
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
          {canAddSubtaskItem && !readOnly && (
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
                  <div className="p-3.5 bg-gray-50 dark:bg-[#0a192f] rounded-[8px] border border-gray-200 dark:border-slate-700 space-y-3">
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                      {lang === 'en' ? 'Subtask Title' : 'Tên subtask'} <span className="text-red-500">*</span>
                      <input
                        type="text"
                        value={newItemTitle}
                        onChange={(e) => setNewItemTitle(e.target.value)}
                        placeholder={lang === 'en' ? 'Enter subtask title...' : 'Nhập tên subtask cần giao...'}
                        maxLength={500}
                        className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary"
                      />
                    </label>

              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                {lang === 'en' ? 'Description / Brief' : 'Mô tả / Brief nội dung'}
                <textarea
                  value={newItemDescription}
                  onChange={(e) => setNewItemDescription(e.target.value)}
                  placeholder={lang === 'en' ? 'Brief description or requirements...' : 'Mô tả tóm tắt nội dung yêu cầu...'}
                  rows={2}
                  className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary resize-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {t('common.priority')}
                  <select
                    value={newItemPriority}
                    onChange={(e) => setNewItemPriority(e.target.value as any)}
                    className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary lowercase cursor-pointer"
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
                    className="mt-1 w-full rounded-[8px] border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-slate-700 dark:bg-[#071325] dark:text-white outline-none focus:border-primary"
                  />
                </label>

                <div className="tw-calendar-picker relative">
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    {lang === 'en' ? 'Due date' : 'Hạn chót'}
                  </label>
                  <input
                    type="text"
                    id={`subtask-new-item-due-${subtask.id}`}
                    readOnly
                    onClick={(e) => {
                      if ((window as any).openCalendar) {
                        (window as any).openCalendar({
                          displayId: `subtask-new-item-due-${subtask.id}`,
                          mode: 'single',
                          maxDate: (parentDetails?.due_date || parentDetails?.end_date) ? (parentDetails.due_date || parentDetails.end_date)!.slice(0, 10) : undefined,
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

              {Boolean(newItemDueDate && (!subtask.due_date || newItemDueDate > subtask.due_date.slice(0, 10))) && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium leading-relaxed">
                  ⚡ {lang === 'en'
                    ? `This deadline extends beyond subtask deadline (${displayDate(subtask.due_date)}). Subtask deadline will be automatically extended to ${displayDate(newItemDueDate)}.`
                    : `Hạn chót này dài hơn hạn chót subtask (${displayDate(subtask.due_date)}). Hạn chót của subtask sẽ tự động được kéo dài đến ${displayDate(newItemDueDate)} khi lưu.`}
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
                  {addingItem ? (lang === 'en' ? 'Adding…' : 'Đang thêm…') : (lang === 'en' ? 'Add item' : 'Thêm việc phát sinh')}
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
            {!editing && !readOnly && canEdit && (
              <button
                type="button"
                onClick={() => {
                  setDraftDescription(description);
                  setDraftImageUrl(imageUrl);
                  setEditing(true);
                }}
                className="p-1 rounded-[6px] text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800/60 transition-colors border-0 shadow-none grid place-items-center cursor-pointer"
                title={lang === 'en' ? 'Edit description' : 'Chỉnh sửa mô tả'}
                aria-label={lang === 'en' ? 'Edit description' : 'Chỉnh sửa mô tả'}
              >
                <Edit3 size={14} />
              </button>
            )}
          </div>
          {editing && !readOnly && canEdit ? (
            <TaskDescriptionEditor
              value={draftDescription}
              onChange={setDraftDescription}
              onSave={saveDetails}
              onCancel={() => setEditing(false)}
              saving={saving}
              placeholder={t('projects.subtaskPlaceholder')}
              autoFocus
            />
          ) : (
            <>
              {!readOnly && canEdit ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setDraftDescription(description);
                    setDraftImageUrl(imageUrl);
                    setEditing(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDraftDescription(description);
                      setDraftImageUrl(imageUrl);
                      setEditing(true);
                    }
                  }}
                  title={lang === 'en' ? 'Click to quick-edit description' : 'Bấm để sửa nhanh mô tả'}
                  className="cursor-pointer rounded-[8px] p-1.5 -m-1.5 hover:bg-blue-100/45 dark:hover:bg-sky-400/10 transition-colors"
                >
                  <TaskDescriptionViewer description={description} />
                </div>
              ) : (
                <TaskDescriptionViewer description={description} />
              )}
              {imageUrl && (
                <a
                  href={imageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
                >
                  <ImagePlus className="h-4 w-4" />{t('projects.openSubtaskImage')}
                </a>
              )}
            </>
          )}
        </section>

        <EntityAttachmentsSection
          attachments={subtaskAttachments.attachments}
          loading={subtaskAttachments.loading}
          uploading={subtaskAttachments.uploading}
          canManage={canManage && !readOnly}
          lang={lang}
          onUploadFiles={subtaskAttachments.uploadFiles}
          onRemoveAttachment={subtaskAttachments.removeAttachment}
        />

        <TaskComments key={`${profile?.id}:${entityType}:${subtask.id}`} target={{kind:entityType,id:subtask.id}} people={people} collaboratorIds={subtaskCollaborators} allowMobileEditing focusRequest={commentsFocusToken || commentFocus ? `${commentsFocusToken}:${commentFocus}` : undefined} onSent={async (body,mentions) => { onUpdated(); await notifyMentionedPeople(body,mentions); }} onDeleted={() => { onUpdated(); }}/>

      </div>


    </aside>
  </>
  );
};
