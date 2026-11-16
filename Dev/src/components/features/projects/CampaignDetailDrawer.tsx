import {EntityStatusField} from './EntityStatusField';
import {EntityActionBadges} from './EntityActionBadges';
import React from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import {supabase} from '../../../services/supabase';
import toast from 'react-hot-toast';
import {WorkflowTrackingSummary} from './WorkflowTrackingSummary';

import {Avatar} from '../../common/Avatar';
import {CommentPreviewPopover} from '../../common/CommentPreviewPopover';
import {SmartCommentInput} from '../comments/SmartCommentInput';
import {CommentMessage} from '../comments/CommentMessage';
import {MultiSelect} from '../../common/MultiSelect';
import {MessageSquare,Plus,Users,X,Trash2,Calendar,Clock3,ListTodo,Check,CheckCircle2,Edit3,ChevronDown,Layers,ArrowLeft} from 'lucide-react';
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
 const location = useLocation();
 const navigate = useNavigate();
 const canGoBack = Boolean((location.state as { canGoBack?: boolean } | null)?.canGoBack);
 const {departments,departmentId,setDepartmentId,editStatus,setEditStatus,t,lang,setParams,workflow,setSourceTask,profile,selectedCampaign,setSelectedCampaign,selectedRoot,deletingIds,title,setTitle,start,setStart,due,setDue,primaryOwnerId,setPrimaryOwnerId,campaignObjective,setCampaignObjective,campaignBudget,setCampaignBudget,campaignSubtasks,campaignComments,campaignSubtaskCommentCounts,campaignSubtaskChecklistCounts,campaignSubtaskQuantities,hasMentionOrUnread,campaignNewSubtask,setCampaignNewSubtask,campaignSubtaskOwner,setCampaignSubtaskOwner,campaignSubtaskDue,setCampaignSubtaskDue,campaignSubtaskQuantity,setCampaignSubtaskQuantity,campaignSubtaskPriority,setCampaignSubtaskPriority,showCampaignSubtaskForm,setShowCampaignSubtaskForm,campaignComment,setCampaignComment,campaignEditMode,setCampaignEditMode,setSelectedSubtask,visiblePeople,people,statusFilter,campaignCommentInput,removeCampaignSubtask,toggleCampaignSubtask,removeCampaignComment,saveEditedCampaignComment,addCampaignSubtask,addCampaignComment,saveCampaignEdit,allowPhaseCreation,setAllowPhaseCreation}=state;
 const handleBack = () => {
   if (canGoBack) {
     navigate(-1);
     return;
   }
   setSelectedCampaign(null);
   setParams({}, { replace: true });
 };
  const [subtasksCollapsed, setSubtasksCollapsed] = React.useState(false);
  const [isEditingDesc, setIsEditingDesc] = React.useState(false);
  const [descDraft, setDescDraft] = React.useState('');
  const [savingDesc, setSavingDesc] = React.useState(false);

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
  const formatCreatedAt = (value?: string | null) => {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    return `${time} ${date}`;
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
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 px-6 py-4 border-b border-gray-200 dark:border-slate-700 shrink-0">
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] -ml-2 rounded-[8px] grid place-items-center cursor-pointer transition-colors hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white shrink-0"
              title={lang === 'en' ? 'Back' : 'Quay lại'}
              aria-label={lang === 'en' ? 'Back' : 'Quay lại'}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 min-w-0 self-center">
              <h3 className="font-bold text-xl text-gray-900 dark:text-white break-words leading-snug">{selectedCampaign.name}</h3>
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
              canManage={canManageCampaign}
              entityType="campaign"
              entityId={selectedCampaign.id}
              entityName={selectedCampaign.name}
            >
              {Boolean(departments.find(d => String(d.id) === String(selectedCampaign.department_id))?.name) && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-semibold border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 shadow-2xs truncate max-w-full">
                  {lang === 'en' ? 'Department' : 'Phòng ban'}: {departments.find(d => String(d.id) === String(selectedCampaign.department_id))?.name}
                </span>
              )}
            </EntityActionBadges>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-[8px] bg-slate-50 dark:bg-[#071325]/50 border border-blue-100 dark:border-slate-700 text-sm">
              <div>
                <p className="text-[10px] uppercase text-gray-400">{t('common.owner')}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {(workflow.tracks.find(track => track.entity_type === "campaign" && track.entity_id === selectedCampaign.id)?.pics || []).map(person => (
                    <span key={person.id} className="flex items-center gap-1.5 text-xs font-semibold">
                      <Avatar name={person.name} src={person.avatar_url} className="w-5 h-5 text-[10px]" />
                      {person.name}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[10px] uppercase text-gray-400 mb-1">{t('common.timeline')}</p>
                <div className="mt-1 flex items-center gap-1.5 flex-wrap text-sm">
                  <span className="font-normal text-gray-700 dark:text-gray-300">{dateValue(selectedCampaign.start_date || '')}</span>
                  <span className="text-gray-400">–</span>
                  <span className="font-bold text-red-600 dark:text-red-400">{dateValue(selectedCampaign.end_date || '')}</span>
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[10px] uppercase text-gray-400">{t('common.creator')}</p>
                <div className="mt-1 font-semibold flex items-center gap-2">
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
                  <textarea value={descDraft} onChange={e => setDescDraft(e.target.value)} className="w-full p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-[#071325] outline-none min-h-24 text-sm text-gray-900 dark:text-white focus:border-primary" placeholder={lang === 'en' ? 'Enter campaign description / objectives...' : 'Nhập mô tả / mục tiêu chiến dịch...'} />
                  <div className="grid grid-flow-col auto-cols-max gap-2 justify-end">
                    <button type="button" onClick={() => setIsEditingDesc(false)} className="px-3 py-1.5 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 rounded-[6px] text-xs font-semibold hover:bg-gray-200 dark:hover:bg-slate-700 transition-colors">{t('common.cancel')}</button>
                    <button type="button" disabled={savingDesc} onClick={handleSaveDesc} className="px-3 py-1.5 bg-[#002e6d] text-white rounded-[6px] text-xs font-semibold hover:bg-[#002150] transition-colors disabled:opacity-50">{savingDesc ? (lang === 'en' ? 'Saving...' : 'Đang lưu...') : t('common.save')}</button>
                  </div>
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
                          const pIdx = s.workflow_phase_id ? campaignPhases.findIndex(p => p.id === s.workflow_phase_id) : -1;
                          const assignedPhase = pIdx >= 0 ? campaignPhases[pIdx] : null;

                          return (
                            <div
                              key={s.id}
                              onClick={() => setSelectedSubtask(s)}
                              className={`p-3 rounded-[8px] border text-sm group relative transition-all cursor-pointer min-w-0 overflow-hidden ${deletingIds.includes(s.id) ? "animate-fade-out" : ""} ${
                                isTaskDone(s.status)
                                  ? 'border-emerald-400/70 dark:border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-100/60'
                                  : 'border-gray-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a192f]/50 hover:bg-gray-100/60 dark:hover:bg-slate-800/70'
                              }`}
                            >
      {/* Hover action buttons in top-right (REQ-TOT-05 / Slide 4) */}
      <div
        className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity grid grid-flow-col auto-cols-max items-center gap-1 z-10"
        onClick={event => event.stopPropagation()}
      >
        {canToggle && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); void toggleCampaignSubtask(s); }}
            title={isTaskDone(s.status) ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
            aria-label={isTaskDone(s.status) ? (lang === 'en' ? 'Reopen' : 'Mở lại') : (lang === 'en' ? 'Mark done' : 'Hoàn thành nhanh')}
            className="p-1 rounded-lg text-emerald-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
          >
            <Check size={13} strokeWidth={2.5} />
          </button>
        )}
        <TaskPinButton taskId={taskKey('campaign_subtask', s.id)} size={13} className="!p-1" />
        {selectedRoot && (
          <button
            type="button"
            onClick={() => removeCampaignSubtask(s.id)}
            title={lang === 'en' ? 'Delete task' : 'Xóa task'}
            aria-label={lang === 'en' ? 'Delete task' : 'Xóa task'}
            className="p-1 rounded-lg text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-gray-200/60 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Main content layout: Title (with done checkmark icon) + Metadata (REQ-TOT-05 / Slide 4) */}
      <div className="min-w-0 grid grid-cols-1 gap-1.5 pr-14 select-none">
        {/* Row 1: Title */}
        <span className={`text-sm font-semibold inline-block break-words whitespace-normal leading-snug ${isTaskDone(s.status) ? 'line-through text-gray-400 dark:text-slate-500' : 'text-gray-900 dark:text-white'}`}>
          {s.title}
          {isTaskDone(s.status) && (
            <CheckCircle2 size={14} className="inline-block ml-1.5 text-emerald-500 dark:text-emerald-400 shrink-0 align-middle" />
          )}
        </span>

          {/* Row 2: Badges */}
          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 overflow-x-auto scrollbar-none text-xs">
            <span className={`px-2 py-0.5 rounded-[6px] text-[11px] font-semibold lowercase ${priorityClass(s.priority || (selectedCampaign as any)?.priority || 'medium')}`}>
              {t(`common.${s.priority || (selectedCampaign as any)?.priority || 'medium'}` as any).toLowerCase()}
            </span>
            {assignedPhase && (
              <span
                title={lang === 'en' ? `Assigned to phase: ${assignedPhase.title || pIdx + 1}` : `Giai đoạn: ${assignedPhase.title || pIdx + 1}`}
                className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-[6px] border border-amber-200/80 dark:border-amber-800/60 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <Layers size={11} /> {assignedPhase.title?.trim() ? `${assignedPhase.position || pIdx + 1}. ${assignedPhase.title.trim()}` : `Phase ${assignedPhase.position || pIdx + 1}`}
              </span>
            )}
            {Boolean(campaignSubtaskQuantities?.[s.id] || s.quantity) && (
              <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                SL: {campaignSubtaskQuantities?.[s.id] || s.quantity}
              </span>
            )}
            {s.due_date && (
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-[6px] border border-red-200/80 dark:border-red-800/60 bg-red-50/80 text-red-600 dark:bg-red-950/30 dark:text-red-400">
                <Calendar size={11} /> {dateValue(s.due_date)}
              </span>
            )}
            {campaignSubtaskChecklistCounts[s.id]?.total > 0 && (() => {
              const { done, total } = campaignSubtaskChecklistCounts[s.id];
              const isAllDone = done === total && total > 0;
              return (
                <span
                  title={lang === 'en' ? `Subtask: ${done}/${total} completed` : `Subtask: ${done}/${total} hoàn thành`}
                  className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-[6px] border ${
                    isAllDone
                      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/60 dark:border-emerald-800/60'
                      : 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-200/60 dark:border-sky-800/60'
                  }`}
                >
                  <ListTodo size={11} />
                  <span>{done}/{total}</span>
                </span>
              );
            })()}
            {campaignSubtaskCommentCounts[s.id] > 0 && (
              <CommentPreviewPopover
                entityType="campaign_subtask"
                entityId={s.id}
                entityTitle={s.title}
                count={campaignSubtaskCommentCounts[s.id]}
                hasUnreadDot={Boolean(Number(s.assignee_id) === Number(profile?.id) || hasMentionOrUnread?.[s.id])}
                onOpenFull={() => setSelectedSubtask(s)}
              />
            )}
          </div>

          {/* Row 3: Meta */}
          {(s.assignee || s.created_at) && (
            <div className="grid grid-flow-col auto-cols-max items-center gap-2 text-xs text-gray-500 dark:text-gray-400 overflow-x-auto scrollbar-none">
              {s.assignee && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 bg-gray-100 dark:bg-slate-700 px-2 py-0.5 rounded-md text-gray-700 dark:text-gray-300 text-[11px] font-medium">
                  <Avatar name={s.assignee.name} src={s.assignee.avatar_url || undefined} className="w-4 h-4 text-[9px]" />
                  <span className="line-clamp-1">{s.assignee.name}</span>
                </span>
              )}
              {s.created_at && (
                <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-normal text-gray-400 dark:text-gray-500">
                  <Clock3 size={11} />
                  <span>{formatCreatedAt(s.created_at)}</span>
                  {s.updated_at && new Date(s.updated_at).getTime() > new Date(s.created_at).getTime() + 1000 && (
                    <span>· {lang === 'en' ? 'Edited' : 'Đã chỉnh sửa'}</span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  })}
</div>
      );
    })()}
    {selectedRoot && !showCampaignSubtaskForm && <button onClick={() => setShowCampaignSubtaskForm(true)} className="mt-3 px-4 py-2 text-sm font-semibold text-primary bg-primary/10 hover:bg-primary/20 rounded-[8px] transition-colors border border-primary/20 w-full text-center border-dashed"><Plus size={16} className="inline mr-1" /> {t('projects.addSubtask')}</button>}
{selectedRoot && showCampaignSubtaskForm && (
  <div className="mt-3 p-3 bg-gray-50 dark:bg-[#0a192f] rounded-[8px] border border-gray-200 dark:border-slate-700 space-y-3">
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
)}</>)}</section><section><h3 className="font-bold text-sm flex gap-2 items-center mb-3"><MessageSquare size={16}/> {t('common.activityComments')}</h3><div className="space-y-3">{campaignComments.map(c => <CommentMessage key={c.id} id={c.id} authorId={c.user_id} actorId={profile?.id}
        authorName={c.user?.name || 'Member'} avatarUrl={c.user?.avatar_url} body={c.metadata?.body || ''} createdAt={c.created_at} editedAt={c.new_value?.edited_at}
        onEdit={saveEditedCampaignComment} onDelete={removeCampaignComment}
        onReply={()=>{setCampaignComment(value=>`${value}${value && !value.endsWith(' ') ? ' ' : ''}@${(c.user?.name || 'Member').replace(/\s+/g,'')} `);window.setTimeout(()=>campaignCommentInput.current?.focus(),0);}} />)}</div><div className="mt-4"><SmartCommentInput inputRef={campaignCommentInput} value={campaignComment} onChange={setCampaignComment} onSubmit={body => void addCampaignComment(body)} people={visiblePeople} collaboratorIds={campaignCollaboratorIds} placeholder="Add a comment..." /></div></section></div>}

          </div>
        </div>
      )}</>;
}
