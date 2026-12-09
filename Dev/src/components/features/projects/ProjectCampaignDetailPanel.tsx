import { createPortal } from 'react-dom';
import {EntityStatusField} from './EntityStatusField';
import {EntityActionBadges} from './EntityActionBadges';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlinePriorityPopover } from '../../common/QuickEditPopovers';
import { EntityAttachmentsSection } from '../../common/EntityAttachmentsSection';
import { saveParentPicAndSubRoles } from '../../../services/parentRoles';
import { useEntityAttachments } from '../../../hooks/useEntityAttachments';
import {useReadEntityNotifications} from '../../../hooks/useReadEntityNotifications';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { inputDate } from '../../../lib/workflowHub';
import { taskKey, taskLink, isTaskDone } from '../../../lib/taskTracking';
import { workflowDateError } from '../../../lib/workflowCalendar';
import { useProjectCampaignDetails } from '../../../hooks/useProjectCampaignDetails';
import { useWorkflowHub } from '../../../hooks/useWorkflowHub';
import { WorkflowTrackingSummary } from './WorkflowTrackingSummary';
import { Building2, X, Trash2, Plus, Users, User, Calendar, ChevronDown, Edit3 } from '../../common/icons';
import { useSidebarPinStore } from '../../../store/sidebarPinStore';
import { TaskPinButton } from '../tasks/TaskPinButton';
import { priorityClass } from './projectPresentation';
import { Avatar } from '../../common/Avatar';
import { SmartCommentInput } from '../comments/SmartCommentInput';
import { CommentMessage, useCommentJumpHighlight } from '../comments/CommentMessage';
import { deleteOwnedComment } from '../../../lib/commentDeletion';
import { editOwnedComment } from '../../../lib/commentEditing';
import { TaskDescriptionViewer } from '../tasks/TaskDescriptionViewer';
import { supabase } from '../../../services/supabase';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../../store/authStore';
import { useTranslation } from '../../../i18n/translations';
import {useMobileReadOnly} from '../../../hooks/useMobileReadOnly';
import {saveTaskDeliverables} from '../../../lib/taskDeliverables';
import {useTaskDetailVisibility} from '../../../hooks/useTaskDetailVisibility';
import {useSmartDrawerOutsideClose} from '../../../hooks/useSmartDrawerOutsideClose';
import {isAdmin, isGlobalManager, isDepartmentLeader, canCloseOrCancelTask} from '../../../lib/roleScope';
import {workAssignmentPeople} from '../../../lib/workAccessScope';

const dateValue = (d?: string | null) => d ? d.split('-').reverse().join('/') : '---';

type PanelProps = {
  item: any;
  kind: 'project' | 'campaign';
  onClose: () => void;
  onOpenSubtask?: (subtask: any, kind: 'project_subtask' | 'campaign_subtask') => void;
  onOpenTask?: (task: any) => void;
  onUpdated?: () => void;
  onHide?: () => void;
  onDelete?: () => void;
  embedded?: boolean;
};
export function ProjectCampaignDetailPanel(props:PanelProps) {
  useTaskDetailVisibility(Boolean(props.item));
  const profile = useAuthStore(s => s.profile);
  return <ProjectCampaignDetailContent key={`${profile?.id}:${profile?.role}:${profile?.employment_level}:${profile?.department_id}:${props.kind}:${props.item.id}`} {...props} />;
}
function ProjectCampaignDetailContent({item,kind,onClose,onOpenSubtask,onOpenTask,onUpdated,onHide,onDelete,embedded = false}:PanelProps) {
  const { t, lang } = useTranslation();
  const pinnedTaskIds = useSidebarPinStore(s => s.pinnedIds);
  useReadEntityNotifications(kind,item.id);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const details = useProjectCampaignDetails(kind, item.id);
  const { profile, subtasks, comments, people, busy, subtaskChecklistCounts } = details;
  const authProfile = useAuthStore(s => s.profile) || profile;
  const readOnly=useMobileReadOnly();
  const canManage=details.canManage&&!readOnly;
  const isParentCreator = Boolean(authProfile?.id && ((details.data || item) as any)?.created_by != null && String(((details.data || item) as any).created_by) === String(authProfile.id));
  const canOperateClosing = canManage || canCloseOrCancelTask(authProfile, { isCreator: isParentCreator, isParentPic: details.canManage });
  const canAddSubtask=details.canAddSubtask&&!readOnly;
  const data = details.data || item;
  const hub = useWorkflowHub();
  const [commentText, setCommentText] = useState('');
  const [width, setWidth] = useState(500);
  const [resizing, setResizing] = useState(false);
  const [subtasksCollapsed, setSubtasksCollapsed] = useState(false);
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [savingDesc, setSavingDesc] = useState(false);
  const [quickEdit, setQuickEdit] = useState<null | 'title' | 'owner' | 'timeline'>(null);
  const ownerAnchorRef = useRef<HTMLButtonElement>(null);
  const entityAttachments = useEntityAttachments(kind, item?.id, (data as any)?.attachment_url);
  const handleQuickUpdateDrawerSubtask = async (subtaskId: string, patch: Record<string, unknown>, successMsg: string) => {
    const rawId = String(subtaskId).replace(/^(ps|cs)-/, '');
    const ok = await details.mutate(
      () => supabase.from(`${kind}_subtasks`).update(patch).eq('id', rawId).select('id').single(),
      successMsg
    );
    if (ok) onUpdated?.();
  };
  const [subtaskQuickEdit, setSubtaskQuickEdit] = useState<{
    subtask: any;
    field: 'priority' | 'due_date' | 'assignee';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const subtaskQuickAnchorRef = useRef<HTMLElement | null>(null);
  subtaskQuickAnchorRef.current = subtaskQuickEdit?.anchorEl || null;
  const timelineAnchorRef = useRef<HTMLButtonElement>(null);

  const handleSaveDesc = async () => {
    if (!item?.id || !canManage) return;
    setSavingDesc(true);
    try {
      const updateField = kind === 'project' ? { description: descDraft } : { objective: descDraft };
      const ok = await details.mutate(
        () => supabase.from(`${kind}s`).update(updateField).eq('id', item.id).select('id').single(),
        lang === 'en' ? 'Description updated' : 'Đã cập nhật mô tả'
      );
      if (ok) {
        onUpdated?.();
        setIsEditingDesc(false);
      }
    } finally {
      setSavingDesc(false);
    }
  };

  const itemCollaboratorIds = useMemo(() => {
    const ids = new Set<string | number>();
    if ((data as any)?.created_by) ids.add((data as any).created_by);
    if ((data as any)?.lead_id) ids.add((data as any).lead_id);
    (subtasks || []).forEach(s => { if (s.assignee_id) ids.add(s.assignee_id); });
    (comments || []).forEach(c => { if (c.user_id) ids.add(c.user_id); });
    return Array.from(ids);
  }, [data, subtasks, comments]);

  // Edit mode states
  const [editMode, setEditMode] = useState(false);
  const [editStatus, setEditStatus] = useState('active');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [start, setStart] = useState('');
  const [due, setDue] = useState('');

  // Subtask form
  const [showSubtaskForm, setShowSubtaskForm] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskOwner, setNewSubtaskOwner] = useState('');
  const [newSubtaskDue, setNewSubtaskDue] = useState('');
  const [newSubtaskQuantity, setNewSubtaskQuantity] = useState('');
  const [newSubtaskPriority, setNewSubtaskPriority] = useState('medium');

  useEffect(() => {
    if (!resizing) return;
    const move = (e: MouseEvent) => setWidth(Math.max(400, Math.min(window.innerWidth - e.clientX, 800)));
    const up = () => setResizing(false);
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [resizing]);

  const saveEdit = async () => {
    if (!title.trim() || !canManage) return;
    const startDate = inputDate(start), dueDate = inputDate(due);
    if (startDate && dueDate && startDate > dueDate) return toast.error('Ngày kết thúc phải từ ngày bắt đầu.');
    const payload = kind === 'project'
      ? { name:title.trim(), description:desc, status:editStatus, start_date:startDate, due_date:dueDate }
      : { name:title.trim(), objective:desc, status:editStatus, start_date:startDate, end_date:dueDate };
    if (await details.mutate(() => supabase.from(`${kind}s`).update(payload).eq('id', item.id).select('id').single(), 'Đã lưu thay đổi')) {
      setEditMode(false); onUpdated?.();
    }
  };

  const highlightedCommentId = useCommentJumpHighlight(
    comments,
    (c: any) => c.user_id ?? c.author_id,
    profile?.id,
    searchParams.get('focus') === 'comments' ? `${kind}:${item.id}:${searchParams.toString()}` : null
  );
  const addComment = async (overrideBody?: string) => {
    const raw = typeof overrideBody === 'string' ? overrideBody : commentText;
    const body = raw.trim();
    if (readOnly||!body || !profile?.id) return;
    if (await details.mutate(() => kind === 'project'
      ? supabase.from('project_comments').insert({project_id:item.id, author_id:profile.id, body}).select('id').single()
      : supabase.from('activity_log').insert({workspace_id:data.workspace_id, user_id:profile.id, entity_type:'campaign', entity_id:item.id, action:'comment', metadata:{body}}).select('id').single(), 'Đã gửi bình luận')) setCommentText('');
  };

  const addSubtask = async () => {
    if (!newSubtaskTitle.trim() || !canAddSubtask) return;
    const startDate = data.start_date || '', dueDate = inputDate(newSubtaskDue) || data.due_date || data.end_date || '';
    const bounds = {start:startDate, due:data.due_date || data.end_date || ''};
    if (workflowDateError(startDate, dueDate, bounds)) return toast.error('Lịch subtask phải nằm trong lịch Project/Campaign.');
    const payload = {title:newSubtaskTitle.trim(), start_date:startDate || null, due_date:dueDate || null, status:'todo',
      priority:newSubtaskPriority || 'medium',
      assignee_id:newSubtaskOwner ? Number(newSubtaskOwner) : null, [`${kind}_id`]:item.id};
    const numQ = Number(newSubtaskQuantity);
    if (await details.mutate(async () => {
      const res = await supabase.from(`${kind}_subtasks`).insert(payload).select('id').single();
      if (res.data?.id && (newSubtaskQuantity || profile?.id)) {
        await saveTaskDeliverables(
          kind === 'project' ? 'project_subtask' : 'campaign_subtask',
          res.data.id,
          { _notification_initial: true, quantity: Number.isFinite(numQ) && numQ > 0 ? numQ : null },
          profile?.id,
          data.workspace_id,
        ).catch((error: any) => {
          toast.error('Đã tạo subtask nhưng chưa lưu được sản lượng: ' + (error?.message || 'Lỗi kết nối'));
        });
      }
      return res;
    }, 'Đã thêm subtask')) {
      setNewSubtaskTitle(''); setNewSubtaskOwner(''); setNewSubtaskDue(''); setNewSubtaskQuantity(''); setNewSubtaskPriority('medium'); setShowSubtaskForm(false); onUpdated?.();
    }
  };

  const [subtaskFilter, setSubtaskFilter] = useState<'open' | 'completed' | 'all'>('all');

  const isManager = isGlobalManager(profile) || isAdmin(profile);
  const isLeader = isDepartmentLeader(profile);
  const myId = profile?.id != null ? Number(profile.id) : null;
  const isItemLeadOrCreator = Boolean(
    myId && (
      (data.lead_id && Number(data.lead_id) === myId) ||
      (data.created_by && Number(data.created_by) === myId)
    )
  );

  const visibleSubtasks = subtasks.filter(sub => {
    if (sub.status === 'deleted' || sub.status === 'archived') return false;
    if (!isManager && !isLeader && !isItemLeadOrCreator) {
      const isAssigned = sub.assignee_id != null && Number(sub.assignee_id) === myId;
      const isCreator = sub.created_by != null && Number(sub.created_by) === myId;
      if (!isAssigned && !isCreator) return false;
    }
    if (subtaskFilter === 'open') return !isTaskDone(sub.status);
    if (subtaskFilter === 'completed') return isTaskDone(sub.status);
    return true;
  });

  const removeSubtask = async (id: string) => {
    if (!canManage) return;
    if (await details.mutate(() => supabase.from(`${kind}_subtasks`).update({status:'deleted'}).eq('id', id).select('id').single(), 'Đã xóa subtask')) onUpdated?.();
  };

  const toggleSubtask = async (sub: any) => {
    const canToggle = canOperateClosing && (canManage || Number(sub.assignee_id) === Number(authProfile?.id));
    if (!canToggle) {
      if (!canOperateClosing) {
        toast.error(lang === 'en' ? 'Only Admin / Manager / Leader can complete tasks.' : 'Chỉ Admin / Manager / Leader mới được thao tác trạng thái Hoàn thành.');
      }
      return;
    }
    const nextStatus = isTaskDone(sub.status) ? 'in_progress' : 'completed';
    if (await details.mutate(() => supabase.from(`${kind}_subtasks`).update({status: nextStatus}).eq('id', sub.id).select('id').single(), nextStatus === 'completed' ? (lang === 'en' ? 'Subtask completed' : 'Đã hoàn thành subtask') : (lang === 'en' ? 'Subtask reopened' : 'Đã mở lại subtask'))) {
      onUpdated?.();
      window.dispatchEvent(new Event('tasks:changed'));
      window.dispatchEvent(new Event(`${kind}s:changed`));
    }
  };

  const shadowClass = kind === 'project' ? 'shadow-drawer-project border-violet-500/20' : 'shadow-drawer-campaign border-amber-500/20';

  const panelRef = useRef<HTMLElement>(null);

  // Smart auto-close detail drawer: collapse only on empty space clicks; keep open when clicking interactive UI
  useSmartDrawerOutsideClose({
    isOpen: Boolean(data) && !embedded,
    disabled: resizing,
    drawerRef: panelRef,
    onClose,
  });

  if (!data) return null;

  const drawerNode = (
    <>
      {!embedded && (
        <div 
          data-drawer-backdrop="true"
          className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:hidden backdrop-blur-xs transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside 
        ref={panelRef}
        style={embedded ? undefined : ({ '--panel-width': `${width}px` } as React.CSSProperties)} 
        className={embedded ? 'grid grid-rows-[auto_minmax(0,1fr)] h-full min-h-0 w-full bg-white dark:bg-[#0a192f]' : `dashboard-detail-drawer opacity-100 bg-white dark:bg-[#0a192f] shrink-0 w-full max-w-full xl:max-w-[calc(100vw-32px)] xl:w-[var(--panel-width)] xl:max-w-[min(var(--panel-width),50vw)] ${shadowClass} ${kind === 'project' ? 'border border-violet-500/20' : 'border border-amber-500/20'} z-[70] drawer-slide-in ${!resizing ? 'transition-[width] duration-200 ease-out' : ''}`}
      >
      {!embedded && <div onMouseDown={() => setResizing(true)} className="hidden xl:block absolute left-0 inset-y-0 w-2 -translate-x-1/2 cursor-col-resize z-10" />}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-6 py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 min-w-0 self-center">
          <InlineDirectText
            value={data.name || ''}
            canEdit={canManage}
            title={canManage ? (lang === 'en' ? 'Click to edit name (Enter = Save, Esc = Cancel)' : 'Bấm để sửa nhanh tên (Enter = Lưu, Esc = Hủy)') : data.name}
            className="font-bold text-xl text-gray-900 dark:text-white break-words leading-snug"
            inputClassName="text-xl font-bold"
            onSave={async (nextName) => {
              if (await details.mutate(() => supabase.from(`${kind}s`).update({ name: nextName }).eq('id', item.id).select('id').single(), lang === 'en' ? 'Name updated' : 'Đã cập nhật tên')) {
                onUpdated?.();
              }
            }}
          />
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${kind==='project' ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800' : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'} border capitalize whitespace-nowrap shrink-0 self-center`}>{kind === 'project' ? t('projects.projects') : t('projects.campaigns')}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t('common.close')}
          aria-label={t('common.close')}
          className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] grid place-items-center p-2 rounded-[8px] hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      
      <div className="p-6 md:p-8 overflow-y-auto custom-scrollbar flex-1">
        {details.error && <p role="alert" className="mb-4 text-sm text-red-500">{details.error}<button onClick={() => void details.refresh()} className="ml-2 underline">Thử lại</button></p>}
        {!details.data ? <p role="status" className="text-sm text-gray-500">{details.loading ? 'Đang tải Project/Campaign…' : ''}</p> : editMode&&!readOnly ? (
          <div className="space-y-5">
            <div><label className="text-xs font-semibold text-gray-500 uppercase">{t('projects.nameLabel')}</label><input value={title} onChange={e=>setTitle(e.target.value)} className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] font-bold outline-none mt-1" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="tw-calendar-picker relative"><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.startDate')}</label><input type="text" id="detail-panel-start" readOnly onClick={e => (window as any).openCalendar?.({ displayId: 'detail-panel-start', mode: 'single', maxDate: due || undefined }, e)} value={start ? dateValue(start) : ''} onChange={e=>setStart(inputDate(e.target.value) || '')} placeholder="dd/mm/yyyy" className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none mt-1 text-sm cursor-pointer"/></div>
              <div className="tw-calendar-picker relative"><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.endDate')}</label><input type="text" id="detail-panel-due" readOnly onClick={e => (window as any).openCalendar?.({ displayId: 'detail-panel-due', mode: 'single', minDate: start || undefined }, e)} value={due ? dateValue(due) : ''} onChange={e=>setDue(inputDate(e.target.value) || '')} placeholder="dd/mm/yyyy" className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none mt-1 text-sm cursor-pointer"/></div>
            </div>
            <EntityStatusField value={editStatus} onChange={setEditStatus} />
            <div><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.description')}</label><textarea value={desc} onChange={e=>setDesc(e.target.value)} className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none min-h-24 mt-1 text-sm" /></div>
            <div className="grid grid-flow-col auto-cols-max gap-3 justify-end mt-6 pt-4 border-t border-gray-100 dark:border-slate-700"><button onClick={() => setEditMode(false)} className="px-5 py-2.5 bg-gray-100 dark:bg-[#0a192f] rounded-[8px] text-sm font-semibold">{t('common.cancel')}</button><button disabled={busy} onClick={saveEdit} className="px-5 py-2.5 bg-[#002e6d] text-white rounded-[8px] text-sm font-semibold">{t('projects.saveChanges')}</button></div>
          </div>
        ) : (
          <div className="space-y-7">
            <EntityActionBadges
              priority={data.priority || 'medium'}
              status={data.status || (kind === 'project' ? 'active' : 'planning')}
              onPriorityChange={async (newPriority) => {
                if (!canManage) return;
                if (await details.mutate(() => supabase.from(`${kind}s`).update({ priority: newPriority }).eq('id', item.id).select('id').single(), 'Đã cập nhật mức ưu tiên')) {
                  onUpdated?.();
                }
              }}
              onStatusChange={async (newStatus) => {
                if (!canManage) return;
                if (await details.mutate(() => supabase.from(`${kind}s`).update({ status: newStatus }).eq('id', item.id).select('id').single(), 'Đã cập nhật trạng thái')) {
                  onUpdated?.();
                }
              }}
              onEdit={() => {
                setTitle(data.name);
                setEditStatus(data.status || (kind === 'project' ? 'active' : 'planning'));
                setDesc(data.description || data.objective || '');
                setStart(data.start_date || '');
                setDue(data.due_date || data.end_date || '');
                setEditMode(true);
              }}
              onHide={canManage && onHide ? () => { onClose(); onHide(); } : undefined}
              onDelete={canManage && onDelete ? () => { onClose(); onDelete(); } : undefined}
              canManage={canManage && !readOnly}
              entityType={kind}
              entityId={item.id}
              entityName={data.name}
            >
              {Boolean((data as any).department_name || (data as any).department?.name) && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-semibold border border-blue-200/80 dark:border-blue-500/35 bg-blue-50/90 dark:bg-blue-500/15 text-[#002e6d] dark:text-blue-200 shadow-2xs">
                  <Building2 size={12} className="shrink-0 opacity-80" />
                  <span>{lang === 'en' ? 'Department' : 'Phòng ban'}: {(data as any).department_name || (data as any).department?.name}</span>
                </span>
              )}
            </EntityActionBadges>
            <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-[8px] bg-slate-50 dark:bg-[#071325]/50 border border-blue-100 dark:border-slate-700 text-sm">
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400 mb-1">{t('common.owner')}</p>
                {canManage ? (
                  <>
                    <button
                      ref={ownerAnchorRef}
                      type="button"
                      onClick={() => setQuickEdit(quickEdit === 'owner' ? null : 'owner')}
                      title={lang === 'en' ? 'Click to change Owner / PIC' : 'Bấm để đổi Owner / PIC'}
                      className="w-full text-left rounded-[6px] p-1 -m-1 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                    >
                <div className="mt-1 grid grid-cols-1 gap-1 justify-items-start">
                  {(details.members || []).filter((m: any) => m.workflow_role !== 'sub_pic').length > 0 ? (
                    (details.members || []).filter((m: any) => m.workflow_role !== 'sub_pic').map((m: any) => {
                      const memberName = m.user?.name || '---';
                      const isPrimary =
                        m.workflow_role === 'primary' ||
                        m.workflow_role === 'lead' ||
                        (data.lead_id != null && Number(m.user_id) === Number(data.lead_id));
                      return (
                        <div
                          key={m.user_id}
                          className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 bg-gray-100 dark:bg-slate-800 rounded-full pr-2.5 pl-1 py-0.5 max-w-full"
                        >
                          <Avatar name={memberName} src={m.user?.avatar_url || undefined} className="w-5 h-5 text-[10px]" />
                          <span className="text-xs font-semibold truncate">
                            {memberName}
                            {isPrimary && <span className="ml-1 text-primary">· {t('common.primary')}</span>}
                          </span>
                        </div>
                      );
                    })
                  ) : data.lead?.name || data.creator?.name ? (
                    <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 bg-gray-100 dark:bg-slate-800 rounded-full pr-2.5 pl-1 py-0.5 max-w-full">
                      <Avatar
                        name={data.lead?.name || data.creator?.name || '---'}
                        src={data.lead?.avatar_url || data.creator?.avatar_url || undefined}
                        className="w-5 h-5 text-[10px]"
                      />
                      <span className="text-xs font-semibold truncate">
                        {data.lead?.name || data.creator?.name}
                        {data.lead?.name && <span className="ml-1 text-primary">· {t('common.primary')}</span>}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">{t('common.unassigned')}</span>
                  )}
                </div>
                    </button>
                    {quickEdit === 'owner' && (() => {
                      const picOnlyIds = Array.from(new Set([
                        ...(data.lead_id ? [String(data.lead_id)] : []),
                        ...(details.members || []).filter((m: any) => m.workflow_role !== 'sub_pic').map((m: any) => String(m.user_id)),
                      ]));
                      const subOnlyIds = Array.from(new Set(
                        (details.members || []).filter((m: any) => m.workflow_role === 'sub_pic').map((m: any) => String(m.user_id)).filter((id: string) => !picOnlyIds.includes(id))
                      ));
                      return (
                        <InlinePeoplePopover
                          anchorRef={ownerAnchorRef}
                          title={t('common.owner')}
                          multiple
                          showPrimarySubRoles
                          entityKind={kind}
                          people={workAssignmentPeople(authProfile, people, data.department_id).map((person: any) => ({
                            id: person.id,
                            name: person.name,
                            avatar_url: person.avatar_url,
                            departmentName: person.departments?.name,
                          }))}
                          selectedIds={picOnlyIds}
                          subSelectedIds={subOnlyIds}
                          onSave={() => {}}
                          onSaveRoles={async (picIds, subIds) => {
                            const ok = await details.mutate(
                              () => saveParentPicAndSubRoles(kind, String(item.id), picIds, subIds),
                              lang === 'en' ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC'
                            );
                            if (ok) onUpdated?.();
                          }}
                          onClose={() => setQuickEdit(null)}
                        />
                      );
                    })()}
                  </>
                ) : (
                <div className="mt-1 grid grid-cols-1 gap-1 justify-items-start">
                  {(details.members || []).filter((m: any) => m.workflow_role !== 'sub_pic').length > 0 ? (
                    (details.members || []).filter((m: any) => m.workflow_role !== 'sub_pic').map((m: any) => {
                      const memberName = m.user?.name || '---';
                      const isPrimary =
                        m.workflow_role === 'primary' ||
                        m.workflow_role === 'lead' ||
                        (data.lead_id != null && Number(m.user_id) === Number(data.lead_id));
                      return (
                        <div
                          key={m.user_id}
                          className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 bg-gray-100 dark:bg-slate-800 rounded-full pr-2.5 pl-1 py-0.5 max-w-full"
                        >
                          <Avatar name={memberName} src={m.user?.avatar_url || undefined} className="w-5 h-5 text-[10px]" />
                          <span className="text-xs font-semibold truncate">
                            {memberName}
                            {isPrimary && <span className="ml-1 text-primary">· {t('common.primary')}</span>}
                          </span>
                        </div>
                      );
                    })
                  ) : data.lead?.name || data.creator?.name ? (
                    <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 bg-gray-100 dark:bg-slate-800 rounded-full pr-2.5 pl-1 py-0.5 max-w-full">
                      <Avatar
                        name={data.lead?.name || data.creator?.name || '---'}
                        src={data.lead?.avatar_url || data.creator?.avatar_url || undefined}
                        className="w-5 h-5 text-[10px]"
                      />
                      <span className="text-xs font-semibold truncate">
                        {data.lead?.name || data.creator?.name}
                        {data.lead?.name && <span className="ml-1 text-primary">· {t('common.primary')}</span>}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">{t('common.unassigned')}</span>
                  )}
                </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400 mb-1">{t('common.timeline')}</p>
                {canManage ? (
                  <>
                    <button
                      ref={timelineAnchorRef}
                      type="button"
                      onClick={() => setQuickEdit(quickEdit === 'timeline' ? null : 'timeline')}
                      title={lang === 'en' ? 'Click to edit timeline' : 'Bấm để sửa nhanh thời gian'}
                      className="mt-1 text-sm leading-snug text-left rounded-[6px] px-1.5 py-0.5 -mx-1.5 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                    >
                      <span className="font-normal text-gray-700 dark:text-gray-300 whitespace-nowrap">{dateValue(data.start_date)}</span>{' '}
                      <span className="text-gray-400">–</span>{' '}
                      <span className="font-bold text-red-600 dark:text-red-400 whitespace-nowrap">{dateValue(data.end_date || data.due_date)}</span>
                    </button>
                    {quickEdit === 'timeline' && (
                      <InlineDatePopover
                        anchorRef={timelineAnchorRef}
                        startDate={data.start_date}
                        endDate={data.end_date || data.due_date}
                        mode="range"
                        onSave={async (nextStart, nextEnd) => {
                          const datePatch = kind === 'project'
                            ? { start_date: nextStart || null, due_date: nextEnd || null }
                            : { start_date: nextStart || null, end_date: nextEnd || null };
                          if (await details.mutate(() => supabase.from(`${kind}s`).update(datePatch).eq('id', item.id).select('id').single(), lang === 'en' ? 'Timeline updated' : 'Đã cập nhật thời gian')) {
                            onUpdated?.();
                          }
                        }}
                        onClose={() => setQuickEdit(null)}
                      />
                    )}
                  </>
                ) : (
                  <div className="mt-1 text-sm leading-snug">
                    <span className="font-normal text-gray-700 dark:text-gray-300 whitespace-nowrap">{dateValue(data.start_date)}</span>{' '}
                    <span className="text-gray-400">–</span>{' '}
                    <span className="font-bold text-red-600 dark:text-red-400 whitespace-nowrap">{dateValue(data.end_date || data.due_date)}</span>
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400">{t('common.creator')}</p>
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 mt-1">
                  <Avatar name={data.creator?.name || '---'} src={data.creator?.avatar_url} className="w-5 h-5 text-[10px] shadow-sm" />
                  <span className="line-clamp-1 font-semibold">{data.creator?.name || '---'}</span>
                </div>
              </div>
            </div>
            <WorkflowTrackingSummary
              kind={kind}
              id={item.id}
              hub={hub}
              onOpenTask={task => {
                if ((task.id.startsWith('ps-') || task.id.startsWith('cs-')) && onOpenSubtask) {
                  const subKind = task.id.startsWith('cs-') ? 'campaign_subtask' : 'project_subtask';
                  const rawId = task.id.replace(/^(ps|cs)-/, '');
                  const found = visibleSubtasks.find(s => String(s.id) === rawId || String(s.id) === task.id)
                    || subtasks.find(s => String(s.id) === rawId || String(s.id) === task.id);
                  onOpenSubtask(found || { ...task, id: rawId }, subKind);
                  return;
                }
                if (onOpenTask) {
                  onOpenTask(task);
                  return;
                }
                navigate(taskLink(task.id), { state: { canGoBack: true } });
              }}
              statusFilter={subtaskFilter}
            />
            <section><div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-2"><h3 className="font-bold text-sm text-gray-900 dark:text-white">{t('common.description')}</h3>{canManage && !isEditingDesc && (<button type="button" onClick={() => { setDescDraft(data.description || data.objective || ''); setIsEditingDesc(true); }} className="p-1 rounded-[6px] text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800/60 transition-colors border-0 shadow-none grid place-items-center cursor-pointer" title={lang === 'en' ? 'Quick edit description' : 'Chỉnh sửa nhanh mô tả'} aria-label={lang === 'en' ? 'Quick edit description' : 'Chỉnh sửa nhanh mô tả'}><Edit3 size={14} /></button>)}</div>{isEditingDesc ? (<div className="space-y-2"><textarea
                ref={(el) => {
                  if (el) {
                    el.style.height = 'auto';
                    el.style.height = `${el.scrollHeight}px`;
                  }
                }}
                value={descDraft}
                onChange={(e) => {
                  setDescDraft(e.target.value);
                  e.currentTarget.style.height = 'auto';
                  e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                }}
                rows={Math.max(3, (descDraft || '').split('\n').length)}
                className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none text-sm text-gray-900 dark:text-white focus:border-primary overflow-hidden resize-none leading-relaxed"
              /><div className="grid grid-flow-col auto-cols-max gap-2 justify-end"><button type="button" onClick={() => setIsEditingDesc(false)} className="px-3 py-1.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 rounded-[6px] text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-700 transition-colors">{t('common.cancel')}</button><button type="button" disabled={savingDesc || busy} onClick={handleSaveDesc} className="px-3 py-1.5 bg-[#002e6d] text-white rounded-[6px] text-xs font-semibold hover:bg-[#002150] transition-colors disabled:opacity-50">{(savingDesc || busy) ? (lang === 'en' ? 'Saving...' : 'Đang lưu...') : t('common.save')}</button></div></div>) : (canManage ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => { setDescDraft(data.description || data.objective || ''); setIsEditingDesc(true); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDescDraft(data.description || data.objective || ''); setIsEditingDesc(true); } }}
                title={lang === 'en' ? 'Click to quick-edit description' : 'Bấm để sửa nhanh mô tả'}
                className="cursor-pointer rounded-[8px] p-1.5 -m-1.5 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
              >
                <TaskDescriptionViewer description={data.description || data.objective} />
              </div>
            ) : (
              <TaskDescriptionViewer description={data.description || data.objective} />
            ))}</section>
            
            <section>
              {(() => {
                const validPanelSubtasks = visibleSubtasks.filter(s => (s as any).status !== 'deleted');
                const doneCount = validPanelSubtasks.filter(s => isTaskDone((s as any).status)).length;
                const openCount = validPanelSubtasks.filter(s => !isTaskDone((s as any).status)).length;
                return (
                  <div className="grid grid-cols-1 gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setSubtasksCollapsed(v => !v)}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center justify-self-start gap-x-2 gap-y-1.5 max-w-full font-bold text-sm text-gray-900 dark:text-white hover:text-primary transition-colors cursor-pointer select-none text-left"
                      aria-expanded={!subtasksCollapsed}
                      title={subtasksCollapsed ? (lang === 'en' ? 'Expand tasks' : 'Mở rộng task') : (lang === 'en' ? 'Collapse tasks' : 'Thu gọn task')}
                    >
                      <Users size={16} className="shrink-0" />
                      <span className="min-w-0 leading-snug">{kind === 'campaign' ? t('projects.tasksInCampaign') : t('projects.tasksInProject')}</span>
                      <ChevronDown size={15} className={`text-gray-400 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${subtasksCollapsed ? '-rotate-90' : ''}`} />
                      {(doneCount > 0 || openCount > 0) && (
                        <div className="col-span-full grid grid-flow-col auto-cols-max items-center gap-1.5">
                          {doneCount > 0 && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                              {doneCount} {lang === 'en' ? 'completed' : 'hoàn thành'}
                            </span>
                          )}
                          {openCount > 0 && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                              {openCount} {lang === 'en' ? 'in progress' : 'chưa hoàn thành'}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                    <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${subtasksCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`} aria-hidden={subtasksCollapsed}>
                      <div className="min-h-0 overflow-hidden">
                      <div className="grid grid-flow-col auto-cols-max items-center justify-self-start gap-1 bg-slate-100 dark:bg-[#0a192f] p-0.5 rounded-lg text-xs max-w-full overflow-x-auto scrollbar-none">
                        <button type="button" onClick={() => setSubtaskFilter('open')} className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer ${subtaskFilter === 'open' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 font-bold shadow-2xs' : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}>{t('common.active') || 'Chưa xong'}</button>
                        <button type="button" onClick={() => setSubtaskFilter('completed')} className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer ${subtaskFilter === 'completed' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 font-bold shadow-2xs' : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}>{t('common.completed') || 'Đã xong'}</button>
                        <button type="button" onClick={() => setSubtaskFilter('all')} className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer ${subtaskFilter === 'all' ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white font-bold shadow-2xs' : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}>{t('common.all') || 'Tất cả'}</button>
                      </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${subtasksCollapsed ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'}`} aria-hidden={subtasksCollapsed}>
              <div className="min-h-0 overflow-hidden">
              <div className="space-y-2">
                {visibleSubtasks.length === 0 ? (
                  <p className="text-xs text-gray-400 dark:text-gray-500 py-2 italic">{t('common.noData')}</p>
                ) : visibleSubtasks.map(sub => {
                  const canToggleSubtaskOwner = canManage || Number(sub.assignee_id) === Number(authProfile?.id);
                  const canToggle = canOperateClosing && canToggleSubtaskOwner;
                  const openSubtask = () => {
                    const subKind = kind === 'campaign' ? 'campaign_subtask' : 'project_subtask';
                    if (onOpenSubtask) {
                      onOpenSubtask(sub, subKind);
                    } else {
                      navigate(taskLink(taskKey(subKind, sub.id)), { state: { canGoBack: true } });
                    }
                  };
                  const canEditSub = !readOnly && (canManage || Number(sub.assignee_id) === Number(authProfile?.id));
                  const done = isTaskDone(sub.status);
                  const qty = Number(sub.quantity ?? sub.subtask_total_quantity ?? 0);
                  const hasQty = qty > 0;
                  const isPinned = pinnedTaskIds.includes(taskKey(`${kind}_subtask`, sub.id));

                  return (
                    <div
                      key={sub.id}
                      onClick={openSubtask}
                      className={`p-2.5 rounded-[8px] border transition-all grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 group group/task relative cursor-pointer z-10 ${
                        done
                          ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/60'
                      }`}
                    >
                      {/* Left: Checkbox + Quantity + Title */}
                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0 overflow-hidden">
                        <div onClick={(e) => e.stopPropagation()} className="inline-grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                          {canToggleSubtaskOwner && (
                            <input
                              type="checkbox"
                              disabled={!canToggle || busy}
                              checked={done}
                              onChange={() => {
                                if (!canToggle) return;
                                void toggleSubtask(sub);
                              }}
                              className="rounded text-blue-600 focus:ring-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                              title={!canOperateClosing ? (lang === 'en' ? 'Only Admin / Manager / Leader can complete tasks' : 'Chỉ Admin / Manager / Leader mới được thao tác Hoàn thành') : done ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
                              aria-label={!canOperateClosing ? (lang === 'en' ? 'Only Admin / Manager / Leader can complete tasks' : 'Chỉ Admin / Manager / Leader mới được thao tác Hoàn thành') : done ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
                            />
                          )}

                          {hasQty && (
                            <InlineDirectText
                              value={String(qty)}
                              displayText={`SL: ${qty}`}
                              inputType="number"
                              minNumber={0}
                              canEdit={Boolean(canEditSub && !busy)}
                              disableOnMobile
                              title={canEditSub ? (lang === 'en' ? 'Click to edit quantity (Enter = Save, Esc = Cancel)' : 'Bấm để sửa số lượng (Enter = Lưu, Esc = Hủy)') : undefined}
                              className="text-[11px] font-bold whitespace-nowrap text-emerald-600 dark:text-emerald-400 shrink-0"
                              inputClassName="!w-14 !min-w-0 text-[10px] font-bold px-1 py-0.5"
                              onSave={(nextVal) => {
                                const num = Math.max(0, Number(nextVal || 0));
                                return handleQuickUpdateDrawerSubtask(sub.id, { quantity: num }, lang === 'en' ? 'Quantity updated' : 'Đã cập nhật số lượng');
                              }}
                            />
                          )}
                        </div>

                        {/* Task Title */}
                        {canEditSub && !busy ? (
                          <InlineDirectText
                            value={sub.title || ''}
                            canEdit
                            disableOnMobile
                            title={lang === 'en' ? `${sub.title} (Click to edit, Enter = Save, Esc = Cancel)` : `${sub.title} (Bấm để sửa, Enter = Lưu, Esc = Hủy)`}
                            className={`text-xs truncate min-w-0 max-w-full ${done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'}`}
                            inputClassName="text-xs font-medium"
                            onSave={(nextTitle) => handleQuickUpdateDrawerSubtask(sub.id, { title: nextTitle }, lang === 'en' ? 'Subtask title updated' : 'Đã cập nhật tên công việc')}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openSubtask(); }}
                            className={`justify-self-start max-w-full text-left text-xs truncate hover:text-primary transition-colors cursor-pointer min-w-0 ${
                              done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'
                            }`}
                            title={sub.title}
                          >
                            {sub.title}
                          </button>
                        )}
                      </div>

                      {/* Right: Sub pill | PIC, Priority, Due date & Hover Actions */}
                      <div onClick={(e) => e.stopPropagation()} className="inline-grid grid-flow-col auto-cols-max items-center justify-end gap-1.5 shrink-0 self-end sm:self-auto ml-6 sm:ml-0">
                        {subtaskChecklistCounts?.[sub.id]?.total > 0 && (() => {
                          const c = subtaskChecklistCounts[sub.id];
                          const allDone = c.done === c.total;
                          return (
                            <>
                              <span className={`text-[10px] font-semibold whitespace-nowrap px-1.5 py-0.5 rounded-[5px] border shrink-0 ${
                                allDone
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                  : 'bg-sky-50 text-sky-600 border-sky-200/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60'
                              }`}>
                                {c.done}/{c.total} Sub
                              </span>
                              <span className="h-3.5 w-px bg-slate-300/80 dark:bg-slate-600/80 shrink-0" aria-hidden="true" />
                            </>
                          );
                        })()}

                        <button
                          type="button"
                          disabled={!canEditSub || busy}
                          onClick={(e) => {
                            if (!canEditSub) return;
                            e.stopPropagation();
                            setSubtaskQuickEdit({ subtask: sub, field: 'assignee', anchorEl: e.currentTarget });
                          }}
                          className={`inline-grid place-items-center ${canEditSub ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 rounded-full transition-all' : 'cursor-default'}`}
                          title={canEditSub ? (lang === 'en' ? 'Click to assign' : 'Bấm để giao người thực hiện') : (sub.assignee?.name || t('common.unassigned'))}
                        >
                          {sub.assignee ? (
                            <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5 items-center p-0.5 rounded-full bg-gray-100/70 dark:bg-slate-700/60 border border-gray-200/60 dark:border-slate-600/60 shadow-2xs">
                              <Avatar
                                name={sub.assignee.name}
                                src={sub.assignee.avatar_url || undefined}
                                className="w-5 h-5 text-[8px] rounded-full shrink-0 border-2 border-white dark:border-slate-800 shadow-2xs"
                              />
                            </div>
                          ) : (
                            <span className="w-5 h-5 rounded-full grid place-items-center bg-gray-100 dark:bg-slate-700 text-gray-400 border border-dashed border-gray-300 dark:border-slate-600 shadow-2xs">
                              <User size={10} />
                            </span>
                          )}
                        </button>

                        {(() => {
                          const subPrio = (sub.priority || data.priority || 'medium').toLowerCase();
                          const prioDot =
                            subPrio === 'urgent'
                              ? 'bg-red-500'
                              : subPrio === 'high'
                                ? 'bg-rose-500'
                                : subPrio === 'low'
                                  ? 'bg-blue-500'
                                  : 'bg-amber-500';
                          return (
                            <button
                              type="button"
                              disabled={!canEditSub || busy}
                              onClick={(e) => {
                                if (!canEditSub) return;
                                e.stopPropagation();
                                setSubtaskQuickEdit({ subtask: sub, field: 'priority', anchorEl: e.currentTarget });
                              }}
                              title={canEditSub ? (lang === 'en' ? 'Click to change priority' : 'Bấm để đổi ưu tiên') : undefined}
                              className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10px] font-semibold capitalize select-none whitespace-nowrap shrink-0 ${canEditSub ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all' : 'cursor-default'} ${priorityClass(subPrio)}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${prioDot}`} />
                              <span>{t(`common.${subPrio}` as any)}</span>
                            </button>
                          );
                        })()}

                        {(sub.due_date || canEditSub) && (
                          <button
                            type="button"
                            disabled={!canEditSub || busy}
                            onClick={(e) => {
                              if (!canEditSub) return;
                              e.stopPropagation();
                              setSubtaskQuickEdit({ subtask: sub, field: 'due_date', anchorEl: e.currentTarget });
                            }}
                            title={canEditSub ? (lang === 'en' ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                            className={`hidden sm:inline-grid grid-flow-col auto-cols-max items-center gap-0.5 text-[10px] text-gray-400 dark:text-slate-400 rounded-[5px] px-1 py-0.5 whitespace-nowrap shrink-0 ${canEditSub ? 'cursor-pointer hover:text-primary dark:hover:text-blue-300 hover:bg-slate-100/80 dark:hover:bg-slate-700/60 transition-colors' : ''}`}
                          >
                            <Calendar size={10} />
                            <span>{sub.due_date ? dateValue(sub.due_date) : (lang === 'en' ? 'Set date' : 'Đặt ngày')}</span>
                          </button>
                        )}

                        {/* Hover Actions (Pin, Edit, Delete) */}
                        <div
                          className={`grid grid-flow-col auto-cols-max items-center overflow-hidden transition-all duration-300 ease-in-out shrink-0 ${
                            isPinned
                              ? 'max-w-[28px] opacity-100 pl-1 group-hover:max-w-[84px] group-hover/task:max-w-[84px] focus-within:max-w-[84px]'
                              : 'max-w-0 opacity-0 pl-0 group-hover:max-w-[84px] group-hover:opacity-100 group-hover:pl-1 group-hover/task:max-w-[84px] group-hover/task:opacity-100 group-hover/task:pl-1 focus-within:max-w-[84px] focus-within:opacity-100 focus-within:pl-1'
                          }`}
                        >
                          <div className="grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                            <TaskPinButton taskId={taskKey(`${kind}_subtask`, sub.id)} size={12} className="!p-1" />
                            <button
                              type="button"
                              disabled={!canEditSub || busy}
                              onClick={(e) => { e.stopPropagation(); openSubtask(); }}
                              className="p-1 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer disabled:hidden shrink-0"
                              title={lang === 'en' ? 'Edit task' : 'Chỉnh sửa đầu việc'}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Xóa ${sub.title}`}
                              disabled={busy || !canManage}
                              onClick={(e) => { e.stopPropagation(); removeSubtask(sub.id); }}
                              className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:hidden shrink-0"
                              title={lang === 'en' ? 'Delete task' : 'Xóa đầu việc'}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {canAddSubtask && (
                <div className="grid grid-cols-1 mt-2">
                  {!showSubtaskForm && (
                    <button
                      type="button"
                      onClick={() => setShowSubtaskForm(true)}
                      className="justify-self-start inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-primary dark:text-sky-300 rounded-[8px] border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-all cursor-pointer"
                    >
                      <Plus size={14} /> {t('projects.addSubtask')}
                    </button>
                  )}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                      showSubtaskForm ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="p-3 bg-gray-50 dark:bg-[#0a192f] rounded-[8px] border border-gray-200 dark:border-slate-700 space-y-2.5">
                        <input
                          value={newSubtaskTitle}
                          onChange={e=>setNewSubtaskTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); void addSubtask(); }
                            if (e.key === 'Escape') { e.preventDefault(); setShowSubtaskForm(false); }
                          }}
                          placeholder={t('projects.subtaskPlaceholder')}
                          className="w-full h-[34px] px-2.5 text-xs rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select
                            value={newSubtaskOwner}
                            onChange={e=>setNewSubtaskOwner(e.target.value)}
                            className="w-full min-w-0 h-[34px] px-2.5 text-xs rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none"
                          >
                            <option value="">{t('common.selectPic')}</option>
                            {workAssignmentPeople(profile, people, data?.department_id).map(p=><option key={p.id} value={p.id}>{p.name} {p.departments?.name ? '('+p.departments.name+')' : ''}</option>)}
                          </select>
                          <select
                            value={newSubtaskPriority}
                            onChange={e=>setNewSubtaskPriority(e.target.value)}
                            className="w-full min-w-0 h-[34px] px-2.5 text-xs rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none font-medium"
                          >
                            <option value="low">{t('common.low')}</option>
                            <option value="medium">{t('common.medium')}</option>
                            <option value="high">{t('common.high')}</option>
                            <option value="urgent">{t('common.urgent')}</option>
                          </select>
                          <div className="tw-calendar-picker relative w-full min-w-0">
                            <input
                              type="text"
                              id="detail-panel-new-subtask-due"
                              readOnly
                              onClick={e => (window as any).openCalendar?.({ displayId: 'detail-panel-new-subtask-due', mode: 'single', minDate: data.start_date || undefined, maxDate: data.due_date || data.end_date || undefined }, e)}
                              value={newSubtaskDue ? dateValue(newSubtaskDue) : ''}
                              onChange={e=>setNewSubtaskDue(inputDate(e.target.value) || '')}
                              placeholder="dd/mm/yyyy"
                              className="w-full min-w-0 h-[34px] px-2.5 text-xs rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none cursor-pointer"
                            />
                          </div>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={newSubtaskQuantity}
                            onChange={e=>setNewSubtaskQuantity(e.target.value)}
                            placeholder="SL"
                            title={t('tasks.quantity')}
                            className="w-full min-w-0 h-[34px] px-2.5 text-xs rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none"
                          />
                        </div>
                        <div className="grid grid-flow-col justify-end items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowSubtaskForm(false)}
                            className="px-3 py-1.5 text-xs font-medium rounded-[8px] text-slate-600 dark:text-slate-300 hover:bg-gray-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={addSubtask}
                            className="px-3.5 py-1.5 rounded-[8px] bg-[#002e6d] text-white text-xs font-semibold hover:bg-[#002557] transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                          >
                            {t('common.add')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div></div></section>

            <EntityAttachmentsSection
              attachments={entityAttachments.attachments}
              loading={entityAttachments.loading}
              uploading={entityAttachments.uploading}
              canManage={!readOnly && canManage}
              lang={lang}
              onUploadFiles={entityAttachments.uploadFiles}
              onRemoveAttachment={entityAttachments.removeAttachment}
            />

            <section>
              <p className="text-xs font-semibold text-gray-500 dark:text-slate-400 mb-3">Comments {comments.length > 0 && <span>({comments.length})</span>}</p>
              {comments.length > 0 && <div className="space-y-3 mb-4">
                {comments.map(c => <CommentMessage key={c.id} id={c.id} authorId={c.user_id} highlighted={highlightedCommentId === c.id}
                  actorId={profile?.id} authorName={c.author?.name || 'Member'} avatarUrl={c.author?.avatar_url}
                  body={c.body} createdAt={c.created_at} editedAt={kind === 'project' ? c.edited_at : c.new_value?.edited_at} readOnly={readOnly}
                  onEdit={async(id,body)=>{
                    if(readOnly||!profile?.id) return false;
                    await editOwnedComment(supabase,{kind,id:item.id},id,profile.id,body);
                    await details.refresh();onUpdated?.();return true;
                  }}
                  onDelete={async id=>{
                    if(readOnly||!profile?.id) return false;
                    await deleteOwnedComment(supabase,{kind,id:item.id},id,profile.id);
                    await details.refresh();onUpdated?.();return true;
                  }}/>) }
              </div>}
              {!readOnly&&<div className="mt-2">
                <SmartCommentInput
                  value={commentText}
                  onChange={setCommentText}
                  onSubmit={body => void addComment(body)}
                  people={people}
                  collaboratorIds={itemCollaboratorIds}
                  disabled={busy || !profile?.id}
                  saving={busy}
                  placeholder="Add a comment..."
                />
              </div>}

            </section>
          </div>
        )}
      </div>
      {subtaskQuickEdit?.field === 'priority' && (
        <InlinePriorityPopover
          key={`panel-sub-prio-${subtaskQuickEdit.subtask.id}`}
          anchorRef={subtaskQuickAnchorRef}
          value={subtaskQuickEdit.subtask.priority || 'medium'}
          onSelect={(nextPriority) =>
            handleQuickUpdateDrawerSubtask(
              subtaskQuickEdit.subtask.id,
              { priority: nextPriority },
              lang === 'en' ? 'Priority updated' : 'Đã cập nhật mức ưu tiên'
            )
          }
          onClose={() => setSubtaskQuickEdit(null)}
        />
      )}
      {subtaskQuickEdit?.field === 'due_date' && (
        <InlineDatePopover
          key={`panel-sub-date-${subtaskQuickEdit.subtask.id}`}
          anchorRef={subtaskQuickAnchorRef}
          mode="single"
          endDate={subtaskQuickEdit.subtask.due_date || ''}
          onSave={(_s, nextDue) =>
            handleQuickUpdateDrawerSubtask(
              subtaskQuickEdit.subtask.id,
              { due_date: nextDue || null },
              lang === 'en' ? 'Due date updated' : 'Đã cập nhật hạn chót'
            )
          }
          onClose={() => setSubtaskQuickEdit(null)}
        />
      )}
      {subtaskQuickEdit?.field === 'assignee' && (
        <InlinePeoplePopover
          key={`panel-sub-pic-${subtaskQuickEdit.subtask.id}`}
          anchorRef={subtaskQuickAnchorRef}
          title={t('common.owner')}
          people={workAssignmentPeople(profile, people, data?.department_id).map((person: any) => ({
            id: person.id,
            name: person.name,
            avatar_url: person.avatar_url,
            departmentName: person.departments?.name,
          }))}
          selectedIds={subtaskQuickEdit.subtask.assignee_id ? [String(subtaskQuickEdit.subtask.assignee_id)] : []}
          onSave={(ids) => {
            const nextId = ids[0] ? Number(ids[0]) : null;
            return handleQuickUpdateDrawerSubtask(
              subtaskQuickEdit.subtask.id,
              { assignee_id: nextId },
              lang === 'en' ? 'Assignee updated' : 'Đã cập nhật người thực hiện'
            );
          }}
          onClose={() => setSubtaskQuickEdit(null)}
        />
      )}
    </aside>
  </>
  );
  if (!embedded && typeof document !== 'undefined') {
    return createPortal(drawerNode, document.body);
  }
  return drawerNode;
}
