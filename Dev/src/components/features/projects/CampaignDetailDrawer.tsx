import {EntityStatusField} from './EntityStatusField';
import {EntityActionBadges} from './EntityActionBadges';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlinePriorityPopover } from '../../common/QuickEditPopovers';
import { EntityAttachmentsSection } from '../../common/EntityAttachmentsSection';
import { saveParentPicAndSubRoles } from '../../../services/parentRoles';
import { useEntityAttachments } from '../../../hooks/useEntityAttachments';
import React from 'react';
import {supabase} from '../../../services/supabase';
import toast from 'react-hot-toast';
import {WorkflowTrackingSummary} from './WorkflowTrackingSummary';

import {Avatar} from '../../common/Avatar';
import {CommentPreviewPopover} from '../../common/CommentPreviewPopover';
import {SmartCommentInput} from '../comments/SmartCommentInput';
import {useSearchParams} from 'react-router-dom';
import {CommentMessage, useCommentJumpHighlight} from '../comments/CommentMessage';
import {MultiSelect} from '../../common/MultiSelect';
import {MessageSquare,Plus,Users,User,X,Trash2,Calendar,Edit3,ChevronDown} from '../../common/icons';
import {useSidebarPinStore} from '../../../store/sidebarPinStore';
import {dateValue,priorityClass,getCampaignPriority,setCachedCampaignPriority} from './projectPresentation';
import {TaskPinButton} from '../tasks/TaskPinButton';
import {taskKey,isTaskDone} from '../../../lib/taskTracking';
import {isGlobalManager, isDepartmentLeader, isAdmin} from '../../../lib/roleScope';
import {workAssignmentPeople} from '../../../lib/workAccessScope';
import type {useProjectsController} from '../../../hooks/useProjectsController';
import {useTaskDetailVisibility} from '../../../hooks/useTaskDetailVisibility';
import {PhasePermissionToggle} from './PhasePermissionToggle';
import {getEntityPhasePermission, saveEntityPhasePermission} from '../../../lib/phasePermission';

export function CampaignDetailDrawer({state}:{state:ReturnType<typeof useProjectsController>}){
 useTaskDetailVisibility(Boolean(state.selectedCampaign));
 const pinnedTaskIds = useSidebarPinStore(s => s.pinnedIds);
 const {departments,departmentId,setDepartmentId,editStatus,setEditStatus,t,lang,setParams,workflow,setSourceTask,profile,selectedCampaign,setSelectedCampaign,selectedRoot,deletingIds,title,setTitle,start,setStart,due,setDue,primaryOwnerId,setPrimaryOwnerId,campaignObjective,setCampaignObjective,campaignBudget,setCampaignBudget,campaignSubtasks,campaignComments,campaignSubtaskCommentCounts,campaignSubtaskChecklistCounts,campaignSubtaskQuantities,hasMentionOrUnread,campaignNewSubtask,setCampaignNewSubtask,campaignSubtaskOwner,setCampaignSubtaskOwner,campaignSubtaskDue,setCampaignSubtaskDue,campaignSubtaskQuantity,setCampaignSubtaskQuantity,campaignSubtaskPriority,setCampaignSubtaskPriority,showCampaignSubtaskForm,setShowCampaignSubtaskForm,campaignComment,setCampaignComment,campaignEditMode,setCampaignEditMode,setSelectedSubtask,visiblePeople,people,statusFilter,campaignCommentInput,removeCampaignSubtask,toggleCampaignSubtask,removeCampaignComment,saveEditedCampaignComment,addCampaignSubtask,addCampaignComment,saveCampaignEdit,allowPhaseCreation,setAllowPhaseCreation}=state;
  const [searchParams] = useSearchParams();
  const highlightedCampaignCommentId = useCommentJumpHighlight(
    campaignComments,
    (c: any) => c.user_id ?? c.author_id,
    profile?.id,
    selectedCampaign && searchParams.get('focus') === 'comments' ? `campaign:${selectedCampaign.id}:${searchParams.toString()}` : null
  );
  const [subtasksCollapsed, setSubtasksCollapsed] = React.useState(false);
  const [isEditingDesc, setIsEditingDesc] = React.useState(false);
  const [descDraft, setDescDraft] = React.useState('');
  const [savingDesc, setSavingDesc] = React.useState(false);
  const [quickEdit, setQuickEdit] = React.useState<null | 'name' | 'owner' | 'dates'>(null);
  const ownerRef = React.useRef<HTMLDivElement>(null);
  const campaignAttachments = useEntityAttachments('campaign', selectedCampaign?.id, (selectedCampaign as any)?.attachment_url);
  const handleQuickUpdateCampaignSubtask = async (subtaskId: string, patch: Record<string, unknown>, successMsg: string) => {
    const { error } = await supabase.from('campaign_subtasks').update(patch).eq('id', subtaskId);
    if (error) {
      toast.error(lang === 'en' ? 'Failed to update subtask' : 'Lỗi cập nhật subtask');
      return;
    }
    if ((state as any).setCampaignSubtasks) {
      (state as any).setCampaignSubtasks((prev: any[]) => prev.map((st: any) => (String(st.id) === String(subtaskId) ? { ...st, ...patch } : st)));
    }
    void workflow.refreshTracks();
    toast.success(successMsg);
  };
  const [subtaskQuickEdit, setSubtaskQuickEdit] = React.useState<{
    subtask: any;
    field: 'priority' | 'due_date' | 'assignee';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const subtaskQuickAnchorRef = React.useRef<HTMLElement | null>(null);
  subtaskQuickAnchorRef.current = subtaskQuickEdit?.anchorEl || null;
  const timelineRef = React.useRef<HTMLDivElement>(null);

  const isManager = isGlobalManager(profile) || isAdmin(profile);
  const isLeader = isDepartmentLeader(profile);
  const myId = profile?.id != null ? Number(profile.id) : null;
  const isCampaignLeadOrCreator = Boolean(
    myId && (
      (selectedCampaign?.lead_id && Number(selectedCampaign.lead_id) === myId) ||
      (selectedCampaign?.created_by && Number(selectedCampaign.created_by) === myId)
    )
  );
  const visibleCampaignSubtasks = React.useMemo(() => {
    if (isManager || isLeader || isCampaignLeadOrCreator) return campaignSubtasks || [];
    return (campaignSubtasks || []).filter((s: any) => {
      if (s.assignee_id != null && Number(s.assignee_id) === myId) return true;
      if (s.created_by != null && Number(s.created_by) === myId) return true;
      return false;
    });
  }, [campaignSubtasks, isManager, isLeader, isCampaignLeadOrCreator, myId]);

  const handleSaveDesc = async () => {
    if (!selectedCampaign || !canManageCampaign) return;
    setSavingDesc(true);
    try {
      const { data: updatedRow, error } = await supabase
        .from('campaigns')
        .update({ objective: descDraft })
        .eq('id', selectedCampaign.id)
        .select('id')
        .single();
      if (error || !updatedRow) throw error || new Error('Không có quyền lưu thay đổi này.');
      const updated = { ...selectedCampaign, objective: descDraft };
      setSelectedCampaign(updated);
      if ((state as any).setCampaigns) {
        (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, objective: descDraft } : item));
      }
      window.dispatchEvent(new Event('campaigns:changed'));
      toast.success(lang === 'en' ? 'Description updated' : 'Đã cập nhật mô tả');
      setIsEditingDesc(false);
    } catch (err: any) {
      toast.error(err?.message || (lang === 'en' ? 'Failed to update description' : 'Lỗi cập nhật mô tả'));
    } finally {
      setSavingDesc(false);
    }
  };
 const campaignCollaboratorIds = React.useMemo(() => {
   if (!selectedCampaign) return [];
   const ids = new Set<string>();
   if (selectedCampaign.created_by) ids.add(String(selectedCampaign.created_by));
   if (selectedCampaign.lead_id) ids.add(String(selectedCampaign.lead_id));
   const pics = (workflow.tracks.find(track => track.entity_type === 'campaign' && track.entity_id === selectedCampaign.id)?.pics || []);
   pics.forEach(p => ids.add(String(p.id)));
   (campaignSubtasks || []).forEach(s => { if (s.assignee_id) ids.add(String(s.assignee_id)); });
   (campaignComments || []).forEach(c => { if (c.user_id) ids.add(String(c.user_id)); });
   return Array.from(ids);
 }, [selectedCampaign, workflow.tracks, campaignSubtasks, campaignComments]);
 const canManageCampaign = React.useMemo(() => {
   if (!selectedCampaign) return false;
   return Boolean(
     selectedRoot ||
     isGlobalManager(profile) ||
     (profile?.id && selectedCampaign.created_by === profile.id) ||
     (profile?.id && selectedCampaign.lead_id === profile.id)
   );
 }, [selectedCampaign, selectedRoot, profile]);
 return <>{selectedCampaign && (

        <div className="flex flex-col h-full min-h-0 overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-6 py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 min-w-0 self-center">
              <InlineDirectText
                value={selectedCampaign.name}
                canEdit={canManageCampaign}
                title={canManageCampaign ? (lang === 'en' ? 'Click to edit name (Enter = Save, Esc = Cancel)' : 'Bấm để sửa nhanh tên (Enter = Lưu, Esc = Hủy)') : selectedCampaign.name}
                className="font-bold text-xl text-gray-900 dark:text-white break-words leading-snug"
                inputClassName="text-xl font-bold"
                onSave={async (nextName) => {
                  const { data: updatedRow, error } = await supabase.from('campaigns').update({ name: nextName }).eq('id', selectedCampaign.id).select('id').single();
                  if (error || !updatedRow) return toast.error(lang === 'en' ? 'Failed to update name' : 'Lỗi cập nhật tên');
                  setSelectedCampaign({ ...selectedCampaign, name: nextName });
                  if ((state as any).setCampaigns) (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, name: nextName } : item));
                  window.dispatchEvent(new Event('campaigns:changed'));
                  void workflow.refreshTracks();
                  toast.success(lang === 'en' ? 'Campaign name updated' : 'Đã cập nhật tên chiến dịch');
                }}
              />
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap shrink-0 self-center">{t('projects.campaigns')}</span>
            </div>
            <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={t('common.close')}
                title={t('common.close')}
                onClick={() => { setSelectedCampaign(null); setParams({}, { replace: true }); }}
                className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] grid place-items-center p-2 rounded-[8px] hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="p-6 md:p-8 overflow-y-auto custom-scrollbar flex-1">
            {campaignEditMode ? <div className="space-y-5"><div><label className="text-xs font-semibold text-gray-500 uppercase">{t('projects.nameLabel')}</label><div className="relative mt-1"><input value={title} onChange={e=>setTitle(e.target.value)} className="w-full p-2.5 pr-16 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] font-bold outline-none" /><PhasePermissionToggle profile={profile} checked={allowPhaseCreation} onChange={(nextChecked) => { setAllowPhaseCreation(nextChecked); if (selectedCampaign?.id) { void saveEntityPhasePermission(supabase, 'campaign', selectedCampaign.id, nextChecked, profile?.id); } }} visible={true} lang={lang} /></div></div><div className="grid grid-cols-2 gap-3"><div className="tw-calendar-picker relative"><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.startDate')}</label><input type="text" id="edit-camp-start-input" readOnly onClick={e => (window as any).openCalendar?.({ displayId: 'edit-camp-start-input', mode: 'single' }, e)} value={start} onChange={e=>setStart(e.target.value)} placeholder="dd/mm/yyyy" className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none mt-1 text-sm cursor-pointer"/></div><div className="tw-calendar-picker relative"><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.endDate')}</label><input type="text" id="edit-camp-due-input" readOnly onClick={e => (window as any).openCalendar?.({ displayId: 'edit-camp-due-input', mode: 'single' }, e)} value={due} onChange={e=>setDue(e.target.value)} placeholder="dd/mm/yyyy" className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none mt-1 text-sm cursor-pointer"/></div></div><div><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.owner')}</label><MultiSelect options={workAssignmentPeople(profile, people, departmentId || selectedCampaign?.department_id).map(person=>({value:String(person.id),label:person.name+(person.departments?.name?` · ${person.departments.name}`:'')}))} value={primaryOwnerId?[primaryOwnerId]:[]} maxSelected={1} onChange={(ids:string[])=>setPrimaryOwnerId(ids[0]||'')} placeholder={t('common.selectPic')} /></div><div><label className="text-xs font-semibold text-gray-500 uppercase">{t('common.department') || (lang === 'en' ? 'Department' : 'Phòng ban')}</label><select value={departmentId} onChange={e=>setDepartmentId(e.target.value)} className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none mt-1 text-sm text-gray-900 dark:text-white"><option value="">{lang === 'en' ? 'Select department...' : 'Chọn phòng ban...'}</option>{departments.map((dept: any) => (<option key={dept.id} value={dept.id}>{dept.name}</option>))}</select></div><EntityStatusField value={editStatus} onChange={setEditStatus} /><div><label className="text-xs font-semibold text-gray-500 uppercase">{t('projects.objectives')}</label><textarea value={campaignObjective} onChange={e=>setCampaignObjective(e.target.value)} className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none min-h-24 mt-1 text-sm" /></div><div><label className="text-xs font-semibold text-gray-500 uppercase">{t('projects.col.budget')}</label><div className="relative mt-1"><input type="number" min="0" value={campaignBudget} onChange={e=>setCampaignBudget(e.target.value)} className="w-full p-2.5 pr-14 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none text-sm font-semibold" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 dark:text-gray-500 pointer-events-none">VND</span></div></div><div className="grid grid-flow-col auto-cols-max gap-3 justify-end mt-6 pt-4 border-t border-gray-100 dark:border-slate-700"><button onClick={() => setCampaignEditMode(false)} className="px-5 py-2.5 bg-gray-100 dark:bg-[#0a192f] rounded-[8px] text-sm font-semibold">{t('common.cancel')}</button><button onClick={saveCampaignEdit} className="px-5 py-2.5 bg-[#002e6d] text-white rounded-[8px] text-sm font-semibold">{t('projects.saveChanges')}</button></div></div> : <div className="space-y-7"><EntityActionBadges
              priority={getCampaignPriority(selectedCampaign)}
              status={selectedCampaign.status || 'planning'}
              onPriorityChange={async (newPriority) => {
                if (!selectedCampaign || !canManageCampaign) return;
                setCachedCampaignPriority(selectedCampaign.id, newPriority);
                const updated = { ...selectedCampaign, priority: newPriority };
                setSelectedCampaign(updated);
                if ((state as any).setCampaigns) {
                  (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, priority: newPriority } : item));
                }
                window.dispatchEvent(new Event('campaigns:changed'));
                void workflow.refreshTracks();
                toast.success('Đã cập nhật mức ưu tiên');
                try {
                  await supabase.from('activity_log').insert({
                    workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
                    user_id: profile?.id || null,
                    action: 'priority_updated',
                    entity_type: 'campaign',
                    entity_id: selectedCampaign.id,
                    metadata: { priority: newPriority },
                  });
                } catch {}
              }}
              onStatusChange={async (newStatus) => {
                if (!selectedCampaign || !canManageCampaign) return;
                const { data: updatedRow, error } = await supabase
                  .from('campaigns')
                  .update({ status: newStatus })
                  .eq('id', selectedCampaign.id)
                  .select('id')
                  .single();
                if (error || !updatedRow) return toast.error('Lỗi cập nhật trạng thái');
                const updated = { ...selectedCampaign, status: newStatus };
                setSelectedCampaign(updated);
                if ((state as any).setCampaigns) {
                  (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, status: newStatus } : item));
                }
                window.dispatchEvent(new Event('campaigns:changed'));
                void workflow.refreshTracks();
                toast.success('Đã cập nhật trạng thái');
              }}
              onEdit={() => {
                setTitle(selectedCampaign.name);
                setEditStatus(selectedCampaign.status || 'planning');
                setStart(selectedCampaign.start_date || '');
                setDue(selectedCampaign.end_date || '');
                setCampaignObjective(selectedCampaign.objective || '');
                setCampaignBudget(selectedCampaign.budget ? String(selectedCampaign.budget) : '');
                setPrimaryOwnerId(selectedCampaign.lead_id ? String(selectedCampaign.lead_id) : '');
                setDepartmentId(selectedCampaign.department_id ? String(selectedCampaign.department_id) : '');
                setAllowPhaseCreation(getEntityPhasePermission('campaign', selectedCampaign.id));
                setCampaignEditMode(true);
              }}
              onHide={state.canHideOrDeleteParent && state.archiveCampaign ? () => void state.archiveCampaign(selectedCampaign) : undefined}
              onDelete={state.canHideOrDeleteParent && state.removeCampaign ? () => void state.removeCampaign(selectedCampaign) : undefined}
              canManage={canManageCampaign}
              entityType="campaign"
              entityId={selectedCampaign.id}
              entityName={selectedCampaign.name}
            >
              {Boolean(departments.find(d => String(d.id) === String(selectedCampaign.department_id))?.name) && (
                <span className="inline-block whitespace-nowrap px-2.5 py-1 rounded-[6px] text-xs font-semibold border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 shadow-2xs">
                  {lang === 'en' ? 'Department' : 'Phòng ban'}: {departments.find(d => String(d.id) === String(selectedCampaign.department_id))?.name}
                </span>
              )}
            </EntityActionBadges>
            <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-[8px] bg-slate-50 dark:bg-[#071325]/50 border border-blue-100 dark:border-slate-700 text-sm">
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400">{t('common.owner')}</p>
                <div
                  ref={ownerRef}
                  role={canManageCampaign ? 'button' : undefined}
                  tabIndex={canManageCampaign ? 0 : undefined}
                  onClick={() => { if (canManageCampaign) setQuickEdit(quickEdit === 'owner' ? null : 'owner'); }}
                  title={canManageCampaign ? (lang === 'en' ? 'Click to change Owner / PIC' : 'Bấm để đổi Owner / PIC') : undefined}
                  className={`mt-1 grid justify-items-start gap-2 ${canManageCampaign ? 'cursor-pointer rounded-[6px] p-1 -m-1 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors' : ''}`}
                >
                  {(workflow.tracks.find(track => track.entity_type === "campaign" && track.entity_id === selectedCampaign.id)?.pics || []).map(person => (
                    <span key={person.id} className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-xs font-semibold">
                      <Avatar name={person.name} src={person.avatar_url} className="w-5 h-5 text-[10px]" />
                      {person.name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400 mb-1">{t('common.timeline')}</p>
                <div
                  ref={timelineRef}
                  role={canManageCampaign ? 'button' : undefined}
                  tabIndex={canManageCampaign ? 0 : undefined}
                  onClick={() => { if (canManageCampaign) setQuickEdit(quickEdit === 'dates' ? null : 'dates'); }}
                  title={canManageCampaign ? (lang === 'en' ? 'Click to quick-edit timeline' : 'Bấm để sửa nhanh thời gian') : undefined}
                  className={`mt-1 inline-block max-w-full text-sm leading-snug ${canManageCampaign ? 'cursor-pointer rounded-[6px] px-1.5 py-0.5 -mx-1.5 hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors' : ''}`}
                >
                  <span className="font-normal text-gray-700 dark:text-gray-300 whitespace-nowrap">{dateValue(selectedCampaign.start_date || '')}</span>{' '}
                  <span className="text-gray-400">–</span>{' '}
                  <span className="font-bold text-red-600 dark:text-red-400 whitespace-nowrap">{dateValue(selectedCampaign.end_date || '')}</span>
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-gray-400">{t('common.creator')}</p>
                <div className="mt-1 font-semibold grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                  <Avatar name={(selectedCampaign as any)?.creator?.name || '---'} src={(selectedCampaign as any)?.creator?.avatar_url} className="w-5 h-5 text-[10px] shadow-sm" />
                  <span className="line-clamp-1">{(selectedCampaign as any)?.creator?.name || '---'}</span>
                </div>
              </div>
            </div>
            <div id="workflow-phases-summary">
              <WorkflowTrackingSummary
                kind="campaign"
                id={selectedCampaign.id}
                hub={workflow}
                onOpenTask={(task) => {
                  if (task.id.startsWith('cs-') || task.id.startsWith('ps-')) {
                    const rawId = task.id.replace(/^(cs|ps)-/, '');
                    const found = (campaignSubtasks || []).find((s: any) => String(s.id) === rawId || String(s.id) === task.id);
                    if (found) {
                      setSelectedSubtask?.(found);
                      return;
                    }
                  }
                  setSourceTask(task);
                }}
                statusFilter={statusFilter}
              />
            </div>
            <section>
              <div className="grid grid-flow-col auto-cols-max items-center gap-2 mb-2">
                <h3 className="font-bold text-sm text-gray-900 dark:text-white">{t('common.description')}</h3>
                {canManageCampaign && !isEditingDesc && (
                  <button
                    type="button"
                    onClick={() => { setDescDraft(selectedCampaign.objective || ''); setIsEditingDesc(true); }}
                    className="p-1 rounded-[6px] text-gray-400 hover:text-gray-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800/60 transition-colors border-0 shadow-none grid place-items-center cursor-pointer"
                    title={lang === 'en' ? 'Quick edit description' : 'Chỉnh sửa nhanh mô tả'}
                    aria-label={lang === 'en' ? 'Quick edit description' : 'Chỉnh sửa nhanh mô tả'}
                  >
                    <Edit3 size={14} />
                  </button>
                )}
              </div>
              {isEditingDesc ? (
                <div className="space-y-2">
                  <textarea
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
                    placeholder={lang === 'en' ? 'Enter campaign description / objectives...' : 'Nhập mô tả / mục tiêu chiến dịch...'}
                  />
                  <div className="grid grid-flow-col auto-cols-max gap-2 justify-end">
                    <button type="button" onClick={() => setIsEditingDesc(false)} className="px-3 py-1.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 rounded-[6px] text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-700 transition-colors">{t('common.cancel')}</button>
                    <button type="button" disabled={savingDesc} onClick={handleSaveDesc} className="px-3 py-1.5 bg-[#002e6d] text-white rounded-[6px] text-xs font-semibold hover:bg-[#002150] transition-colors disabled:opacity-50">{savingDesc ? (lang === 'en' ? 'Saving...' : 'Đang lưu...') : t('common.save')}</button>
                  </div>
                </div>
              ) : canManageCampaign ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => { setDescDraft(selectedCampaign.objective || ''); setIsEditingDesc(true); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDescDraft(selectedCampaign.objective || ''); setIsEditingDesc(true); } }}
                  title={lang === 'en' ? 'Click to quick-edit description' : 'Bấm để sửa nhanh mô tả'}
                  className="p-4 rounded-[8px] bg-slate-50 dark:bg-[#071325]/50 border border-blue-100 dark:border-slate-700 text-sm text-gray-600 dark:text-gray-300 cursor-pointer hover:border-blue-300 dark:hover:border-slate-500 transition-colors"
                >
                  {selectedCampaign.objective?.trim() ? selectedCampaign.objective : <span className="text-slate-400 italic">{lang === 'en' ? 'Click to add description...' : 'Bấm để thêm mô tả...'}</span>}
                </div>
              ) : selectedCampaign.objective?.trim() ? (
                <div className="p-4 rounded-[8px] bg-slate-50 dark:bg-[#071325]/50 border border-blue-100 dark:border-slate-700 text-sm text-gray-600 dark:text-gray-300">{selectedCampaign.objective}</div>
              ) : null}
            </section>
            <section>
              {(() => {
                const campaignPhases = workflow.tracks.find(t => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(selectedCampaign?.id).trim())?.phases || [];
                const hasPhases = campaignPhases.length > 0;
                const unassignedSubtasks = visibleCampaignSubtasks.filter(subtask => {
                  if (subtask.status === 'deleted') return false;
                  if (!hasPhases) return true;
                  return !subtask.workflow_phase_id;
                });
                const doneCount = unassignedSubtasks.filter(s => isTaskDone(s.status)).length;
                const openCount = unassignedSubtasks.filter(s => !isTaskDone(s.status)).length;
                return (
                  <div className="grid grid-flow-col justify-between items-center mb-3">
                    <button
                      type="button"
                      onClick={() => setSubtasksCollapsed(v => !v)}
                      className="grid grid-flow-col auto-cols-max items-center gap-2 font-bold text-sm text-gray-900 dark:text-white hover:text-primary transition-colors cursor-pointer select-none"
                      aria-expanded={!subtasksCollapsed}
                      title={subtasksCollapsed ? (lang === 'en' ? 'Expand tasks' : 'Mở rộng task') : (lang === 'en' ? 'Collapse tasks' : 'Thu gọn task')}
                    >
                      <Users size={16}/>
                      <span>{t('projects.tasksInCampaign')}</span>
                      {doneCount > 0 && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {doneCount} {lang === 'en' ? 'completed' : 'hoàn thành'}
                        </span>
                      )}
                      {openCount > 0 && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-[6px] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          {openCount} {lang === 'en' ? 'in progress' : 'chưa hoàn thành'}
                        </span>
                      )}
                      <ChevronDown size={15} className={`text-gray-400 transition-transform duration-200 ${subtasksCollapsed ? '-rotate-90' : ''}`} />
                    </button>
                  </div>
                );
              })()}
              {!subtasksCollapsed && (
                <>
                  {(() => {
                    const campaignPhases = workflow.tracks.find(t => t.entity_type === 'campaign' && String(t.entity_id).trim() === String(selectedCampaign?.id).trim())?.phases || [];
                    const hasPhases = campaignPhases.length > 0;
                    const unassignedSubtasks = visibleCampaignSubtasks.filter(subtask => {
                      if (subtask.status === 'deleted') return false;
                      if (!hasPhases) return true;
                      return !subtask.workflow_phase_id;
                    });
                    const visibleSubtasks = unassignedSubtasks.filter(s => statusFilter === 'completed' ? isTaskDone(s.status) : true);

                    if (visibleSubtasks.length === 0) {
                      return null;
                    }

                    return (
                      <div className="space-y-2">
                        {visibleSubtasks.map(s => {
                          const canToggle = selectedRoot || isGlobalManager(profile) || Number(s.assignee_id) === Number(profile?.id);
                          const canEditSub = canManageCampaign || Number(s.assignee_id) === Number(profile?.id);
                          const done = isTaskDone(s.status);
                          const qty = Number(campaignSubtaskQuantities?.[s.id] || s.quantity || 0);
                          const hasQty = qty > 0;
                          const commentCount = campaignSubtaskCommentCounts[s.id] || 0;
                          const isPinned = pinnedTaskIds.includes(taskKey('campaign_subtask', s.id));

                          return (
                            <div
                              key={s.id}
                              onClick={() => setSelectedSubtask(s)}
                              className={`p-2.5 rounded-[8px] border transition-all grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 group group/task relative cursor-pointer z-10 ${deletingIds.includes(s.id) ? "animate-fade-out" : ""} ${
                                done
                                  ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/60'
                              }`}
                            >
                              {/* Left: Checkbox + Quantity + Title + Comment Preview */}
                              <div className={`grid ${commentCount > 0 ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[auto_minmax(0,1fr)]'} items-center gap-2 min-w-0 overflow-hidden`}>
                                <div onClick={(e) => e.stopPropagation()} className="inline-grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                                  <input
                                    type="checkbox"
                                    disabled={!canToggle}
                                    checked={done}
                                    onChange={() => void toggleCampaignSubtask(s)}
                                    className="rounded text-blue-600 focus:ring-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                                    title={done ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
                                    aria-label={done ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
                                  />

                                  {hasQty && (
                                    <InlineDirectText
                                      value={String(qty)}
                                      displayText={`SL: ${qty}`}
                                      inputType="number"
                                      minNumber={0}
                                      canEdit={Boolean(canEditSub)}
                                      disableOnMobile
                                      title={canEditSub ? (lang === 'en' ? 'Click to edit quantity (Enter = Save, Esc = Cancel)' : 'Bấm để sửa số lượng (Enter = Lưu, Esc = Hủy)') : undefined}
                                      className="text-[11px] font-bold whitespace-nowrap text-emerald-600 dark:text-emerald-400 shrink-0"
                                      inputClassName="!w-14 !min-w-0 text-[10px] font-bold px-1 py-0.5"
                                      onSave={(nextVal) => {
                                        const num = Math.max(0, Number(nextVal || 0));
                                        return handleQuickUpdateCampaignSubtask(s.id, { quantity: num }, lang === 'en' ? 'Quantity updated' : 'Đã cập nhật số lượng');
                                      }}
                                    />
                                  )}
                                </div>

                                {/* Task Title */}
                                {canEditSub ? (
                                  <InlineDirectText
                                    value={s.title || ''}
                                    canEdit
                                    disableOnMobile
                                    title={lang === 'en' ? `${s.title} (Click to edit, Enter = Save, Esc = Cancel)` : `${s.title} (Bấm để sửa, Enter = Lưu, Esc = Hủy)`}
                                    className={`text-xs truncate min-w-0 max-w-full ${done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'}`}
                                    inputClassName="text-xs font-medium"
                                    onSave={(nextTitle) => handleQuickUpdateCampaignSubtask(s.id, { title: nextTitle }, lang === 'en' ? 'Subtask title updated' : 'Đã cập nhật tên công việc')}
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setSelectedSubtask(s); }}
                                    className={`justify-self-start max-w-full text-left text-xs truncate hover:text-primary transition-colors cursor-pointer min-w-0 ${
                                      done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'
                                    }`}
                                    title={s.title}
                                  >
                                    {s.title}
                                  </button>
                                )}

                                {/* Comment preview popover */}
                                {commentCount > 0 && (
                                  <CommentPreviewPopover
                                    entityType="campaign_subtask"
                                    entityId={s.id}
                                    entityTitle={s.title}
                                    count={commentCount}
                                    hasUnreadDot={Boolean(Number(s.assignee_id) === Number(profile?.id) || hasMentionOrUnread?.[s.id])}
                                    onOpenFull={() => setSelectedSubtask(s)}
                                  />
                                )}
                              </div>

                              {/* Right: Subtask pill | Assignees (Avatar Stack), Priority, Due date & Hover Actions */}
                              <div onClick={(e) => e.stopPropagation()} className="grid grid-flow-col auto-cols-max items-center shrink-0 self-end sm:self-auto ml-6 sm:ml-0 gap-1.5">
                                <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                                  {campaignSubtaskChecklistCounts?.[s.id]?.total > 0 && (() => {
                                    const c = campaignSubtaskChecklistCounts[s.id];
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
                                    disabled={!canEditSub}
                                    onClick={(e) => {
                                      if (!canEditSub) return;
                                      e.stopPropagation();
                                      setSubtaskQuickEdit({ subtask: s, field: 'assignee', anchorEl: e.currentTarget });
                                    }}
                                    className={`inline-grid place-items-center ${canEditSub ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 rounded-full transition-all' : 'cursor-default'}`}
                                    title={canEditSub ? (lang === 'en' ? 'Click to assign' : 'Bấm để giao người thực hiện') : (s.assignee?.name || t('common.unassigned'))}
                                  >
                                    {s.assignee ? (
                                      <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5 items-center p-0.5 rounded-full bg-gray-100/70 dark:bg-slate-700/60 border border-gray-200/60 dark:border-slate-600/60 shadow-2xs">
                                        <Avatar
                                          name={s.assignee.name}
                                          src={s.assignee.avatar_url || undefined}
                                          className="w-5 h-5 text-[8px] rounded-full shrink-0 border-2 border-white dark:border-slate-800 shadow-2xs"
                                        />
                                      </div>
                                    ) : (
                                      <span className="w-5 h-5 rounded-full grid place-items-center bg-gray-100 dark:bg-slate-700 text-gray-400 border border-dashed border-gray-300 dark:border-slate-600 shadow-2xs">
                                        <User size={10} />
                                      </span>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={!canEditSub}
                                    onClick={(e) => {
                                      if (!canEditSub) return;
                                      e.stopPropagation();
                                      setSubtaskQuickEdit({ subtask: s, field: 'priority', anchorEl: e.currentTarget });
                                    }}
                                    title={canEditSub ? (lang === 'en' ? 'Click to change priority' : 'Bấm để đổi ưu tiên') : undefined}
                                    className={`px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold capitalize select-none shrink-0 ${canEditSub ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all' : 'cursor-default'} ${priorityClass(s.priority || (selectedCampaign as any)?.priority || 'medium')}`}
                                  >
                                    {t(`common.${s.priority || (selectedCampaign as any)?.priority || 'medium'}` as any)}
                                  </button>

                                  {(s.due_date || canEditSub) && (
                                    <button
                                      type="button"
                                      disabled={!canEditSub}
                                      onClick={(e) => {
                                        if (!canEditSub) return;
                                        e.stopPropagation();
                                        setSubtaskQuickEdit({ subtask: s, field: 'due_date', anchorEl: e.currentTarget });
                                      }}
                                      title={canEditSub ? (lang === 'en' ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                                      className={`hidden sm:grid grid-flow-col auto-cols-max items-center gap-0.5 text-[9px] text-gray-400 rounded-[5px] px-1 py-0.5 ${canEditSub ? 'cursor-pointer hover:text-primary dark:hover:text-blue-300 hover:bg-slate-100/80 dark:hover:bg-slate-700/60 transition-colors' : ''}`}
                                    >
                                      <Calendar size={10} />
                                      <span>{s.due_date ? dateValue(s.due_date) : (lang === 'en' ? 'Set date' : 'Đặt ngày')}</span>
                                    </button>
                                  )}
                                </div>

                                {/* Actions (Pin, Edit, Delete) */}
                                <div
                                  className={`grid grid-flow-col auto-cols-max items-center overflow-hidden transition-all duration-300 ease-in-out shrink-0 ${
                                    isPinned
                                      ? 'max-w-[32px] opacity-100 pl-1.5 group-hover:max-w-[120px] group-hover/task:max-w-[120px] focus-within:max-w-[120px]'
                                      : 'max-w-0 opacity-0 pl-0 group-hover:max-w-[120px] group-hover:opacity-100 group-hover:pl-1.5 group-hover/task:max-w-[120px] group-hover/task:opacity-100 group-hover/task:pl-1.5 focus-within:max-w-[120px] focus-within:opacity-100 focus-within:pl-1.5'
                                  }`}
                                >
                                  <div className="grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                                    <TaskPinButton taskId={taskKey('campaign_subtask', s.id)} size={12} className="!p-1" />
                                    <button
                                      type="button"
                                      disabled={!canEditSub}
                                      onClick={(e) => { e.stopPropagation(); setSelectedSubtask(s); }}
                                      className="p-1 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer disabled:hidden shrink-0"
                                      title={lang === 'en' ? 'Edit task' : 'Chỉnh sửa đầu việc'}
                                    >
                                      <Edit3 size={12} />
                                    </button>
                                    {selectedRoot && (
                                      <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); removeCampaignSubtask(s.id); }}
                                        className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer shrink-0"
                                        title={lang === 'en' ? 'Delete task' : 'Xóa task'}
                                        aria-label={lang === 'en' ? 'Delete task' : 'Xóa task'}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
  })}
</div>
      );
    })()}
    {selectedRoot && (
      <div className="grid grid-cols-1 mt-2">
        {!showCampaignSubtaskForm && (
          <button
            type="button"
            onClick={() => setShowCampaignSubtaskForm(true)}
            className="justify-self-start inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-primary dark:text-sky-300 rounded-[8px] border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-all cursor-pointer"
          >
            <Plus size={14} /> {t('projects.addSubtask')}
          </button>
        )}
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            showCampaignSubtaskForm ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="p-3 bg-gray-50 dark:bg-[#0a192f] rounded-[8px] border border-gray-200 dark:border-slate-700 space-y-3">
              <input value={campaignNewSubtask} onChange={e=>setCampaignNewSubtask(e.target.value)} placeholder={t('projects.subtaskPlaceholder')} className="w-full p-2 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none text-sm"/>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select value={campaignSubtaskOwner} onChange={e=>setCampaignSubtaskOwner(e.target.value)} className="p-2 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none text-sm">
                  <option value="">{t('common.selectPic')}</option>
                  {workAssignmentPeople(profile, people, selectedCampaign?.department_id).map(p => <option key={p.id} value={p.id}>{p.name} {p.departments?.name ? '('+p.departments.name+')' : ''}</option>)}
                </select>
                <select value={campaignSubtaskPriority} onChange={e=>setCampaignSubtaskPriority(e.target.value)} className="p-2 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none text-sm font-medium">
                  <option value="low">{t('common.low')}</option>
                  <option value="medium">{t('common.medium')}</option>
                  <option value="high">{t('common.high')}</option>
                </select>
                <input type="number" min="0" step="1" value={campaignSubtaskQuantity} onChange={e=>setCampaignSubtaskQuantity(e.target.value)} placeholder={t('tasks.quantity')} className="p-2 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none text-sm"/>
                <div className="tw-calendar-picker relative w-full">
                  <input type="text" id="campaign-subtask-due-input" readOnly onClick={(e) => { if ((window as any).openCalendar) (window as any).openCalendar({ displayId: 'campaign-subtask-due-input', mode: 'single' }, e); }} value={campaignSubtaskDue} onChange={(e) => setCampaignSubtaskDue(e.target.value)} placeholder="dd/mm/yyyy" className="p-2 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] text-gray-900 dark:text-white outline-none text-sm w-full cursor-pointer"/>
                </div>
              </div>
              <div className="grid grid-flow-col justify-end gap-2">
                <button type="button" onClick={() => setShowCampaignSubtaskForm(false)} className="px-3 py-1.5 text-sm font-medium rounded-[8px] hover:bg-gray-200/70 dark:hover:bg-slate-800 transition-colors">{t('common.cancel')}</button>
                <button type="button" onClick={() => { addCampaignSubtask(); }} className="px-3.5 py-1.5 bg-[#002e6d] text-white text-sm font-semibold rounded-[8px] hover:bg-[#002557] transition-colors shadow-sm">{t('common.add')}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )}</>)}</section>
<EntityAttachmentsSection
  attachments={campaignAttachments.attachments}
  loading={campaignAttachments.loading}
  uploading={campaignAttachments.uploading}
  canManage={canManageCampaign}
  lang={lang}
  onUploadFiles={campaignAttachments.uploadFiles}
  onRemoveAttachment={campaignAttachments.removeAttachment}
/>
<section><h3 className="font-bold text-sm grid grid-flow-col auto-cols-max gap-2 items-center mb-3"><MessageSquare size={16}/> {t('common.activityComments')}</h3><div className="space-y-3">{campaignComments.map(c => <CommentMessage key={c.id} id={c.id} authorId={c.user_id} actorId={profile?.id} highlighted={highlightedCampaignCommentId === c.id}
        authorName={c.user?.name || 'Member'} avatarUrl={c.user?.avatar_url} body={c.metadata?.body || ''} createdAt={c.created_at} editedAt={c.new_value?.edited_at}
        onEdit={saveEditedCampaignComment} onDelete={removeCampaignComment}
        onReply={()=>{setCampaignComment(value=>`${value}${value && !value.endsWith(' ') ? ' ' : ''}@${(c.user?.name || 'Member').replace(/\s+/g,'')} `);window.setTimeout(()=>campaignCommentInput.current?.focus(),0);}} />)}</div><div className="mt-4"><SmartCommentInput inputRef={campaignCommentInput} value={campaignComment} onChange={setCampaignComment} onSubmit={body => void addCampaignComment(body)} people={visiblePeople} collaboratorIds={campaignCollaboratorIds} placeholder="Add a comment..." /></div></section></div>}

          </div>
        {quickEdit === 'owner' && (() => {
          const cTrack = workflow.tracks.find(tr => tr.entity_type === 'campaign' && String(tr.entity_id) === String(selectedCampaign.id));
          const currentPicIds = Array.from(new Set([
            ...(selectedCampaign.lead_id ? [String(selectedCampaign.lead_id)] : []),
            ...((cTrack?.pics || []).map((pic: any) => String(pic.id))),
          ]));
          const currentSubIds = Array.from(new Set(
            (cTrack?.sub_pics || []).map((sp: any) => String(sp.id)).filter(id => !currentPicIds.includes(id))
          ));
          return (
            <InlinePeoplePopover
              anchorRef={ownerRef}
              title={t('common.owner')}
              multiple
              showPrimarySubRoles
              entityKind="campaign"
              people={workAssignmentPeople(profile, people, selectedCampaign.department_id).map((person: any) => ({
                id: person.id,
                name: person.name,
                avatar_url: person.avatar_url,
                departmentName: person.departments?.name,
              }))}
              selectedIds={currentPicIds}
              subSelectedIds={currentSubIds}
              onSave={() => {}}
              onSaveRoles={async (picIds, subIds) => {
                const { error } = await saveParentPicAndSubRoles('campaign', String(selectedCampaign.id), picIds, subIds);
                if (error) return toast.error(lang === 'en' ? 'Failed to update PIC / Sub-PIC' : 'Lỗi cập nhật PIC / Sub-PIC');
                const nextLeadId = picIds[0] ? Number(picIds[0]) : null;
                setSelectedCampaign({ ...selectedCampaign, lead_id: nextLeadId });
                if ((state as any).setCampaigns) (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, lead_id: nextLeadId } : item));
                window.dispatchEvent(new Event('campaigns:changed'));
                void workflow.refreshTracks();
                toast.success(lang === 'en' ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC');
              }}
              onClose={() => setQuickEdit(null)}
            />
          );
        })()}
        {quickEdit === 'dates' && (
          <InlineDatePopover
            anchorRef={timelineRef}
            startDate={selectedCampaign.start_date}
            endDate={selectedCampaign.end_date}
            mode="range"
            onSave={async (nextStart, nextEnd) => {
              const patch = { start_date: nextStart || null, end_date: nextEnd || null };
              const { data: updatedRow, error } = await supabase.from('campaigns').update(patch).eq('id', selectedCampaign.id).select('id').single();
              if (error || !updatedRow) return toast.error(lang === 'en' ? 'Failed to update timeline' : 'Lỗi cập nhật thời gian');
              setSelectedCampaign({ ...selectedCampaign, ...patch });
              if ((state as any).setCampaigns) (state as any).setCampaigns((items: any[]) => items.map((item: any) => item.id === selectedCampaign.id ? { ...item, ...patch } : item));
              window.dispatchEvent(new Event('campaigns:changed'));
              void workflow.refreshTracks();
              toast.success(lang === 'en' ? 'Timeline updated' : 'Đã cập nhật thời gian');
            }}
            onClose={() => setQuickEdit(null)}
          />
        )}
        {subtaskQuickEdit?.field === 'priority' && (
          <InlinePriorityPopover
            key={`camp-sub-prio-${subtaskQuickEdit.subtask.id}`}
            anchorRef={subtaskQuickAnchorRef}
            value={subtaskQuickEdit.subtask.priority || 'medium'}
            onSelect={(nextPriority) =>
              handleQuickUpdateCampaignSubtask(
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
            key={`camp-sub-date-${subtaskQuickEdit.subtask.id}`}
            anchorRef={subtaskQuickAnchorRef}
            mode="single"
            endDate={subtaskQuickEdit.subtask.due_date || ''}
            onSave={(_s, nextDue) =>
              handleQuickUpdateCampaignSubtask(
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
            key={`camp-sub-pic-${subtaskQuickEdit.subtask.id}`}
            anchorRef={subtaskQuickAnchorRef}
            title={t('common.owner')}
            people={workAssignmentPeople(profile, people, selectedCampaign.department_id).map((person: any) => ({
              id: person.id,
              name: person.name,
              avatar_url: person.avatar_url,
              departmentName: person.departments?.name,
            }))}
            selectedIds={subtaskQuickEdit.subtask.assignee_id ? [String(subtaskQuickEdit.subtask.assignee_id)] : []}
            onSave={async (ids) => {
              const nextId = ids[0] ? Number(ids[0]) : null;
              const nextAssignee = nextId ? people.find((p: any) => Number(p.id) === nextId) || null : null;
              await handleQuickUpdateCampaignSubtask(
                subtaskQuickEdit.subtask.id,
                { assignee_id: nextId },
                lang === 'en' ? 'Assignee updated' : 'Đã cập nhật người thực hiện'
              );
              if ((state as any).setCampaignSubtasks) {
                (state as any).setCampaignSubtasks((prev: any[]) =>
                  prev.map((st: any) => (String(st.id) === String(subtaskQuickEdit.subtask.id) ? { ...st, assignee: nextAssignee } : st))
                );
              }
            }}
            onClose={() => setSubtaskQuickEdit(null)}
          />
        )}
        </div>
      )}</>;
}
