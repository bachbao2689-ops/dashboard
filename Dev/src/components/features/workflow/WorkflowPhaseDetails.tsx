import {useTaskCommentCounts} from '../../../hooks/useTaskCommentCounts';
import {useState, useRef, useEffect} from 'react';
import type {WorkflowModel} from '../../../hooks/useWorkflowManagement';
import {X, Code2, Calendar, Clock, User, Edit3, Trash2, ArrowLeft} from '../../common/icons';
import {displayDate} from '../../../lib/workflowHub';
import {WorkflowStatusPicker, WORKFLOW_STATUS_CONFIG, WORKFLOW_STATUS_LABELS_VI, WORKFLOW_STATUS_LABELS_EN, type WorkflowTaskStatus} from '../../features/tasks/WorkflowStatusPicker';
import {WorkflowGateChecklist} from './WorkflowGateChecklist';
import {MultiSelect} from '../../common/MultiSelect';
import {WorkflowDateField} from '../../features/projects/WorkflowDateField';
import {Avatar} from '../../common/Avatar';
import {TaskPinButton} from '../tasks/TaskPinButton';
import {CommentPreviewPopover} from '../../common/CommentPreviewPopover';
import {useSidebarPinStore} from '../../../store/sidebarPinStore';
import {priorityClass} from '../projects/projectPresentation';
import {canCloseOrCancelTask, isRestrictedClosingStatus} from '../../../lib/roleScope';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlinePriorityPopover } from '../../common/QuickEditPopovers';
import { supabase } from '../../../services/supabase';
import toast from 'react-hot-toast';

export function WorkflowPhaseDetails({model}: {model: WorkflowModel}) {
  const {hub, isEn, currentEntity, isCampaign, isDetailOpen, setIsDetailOpen, openTaskComments, openTaskDetails, activePhase, currentPhaseSubtasks, doneSubtasksCount, totalSubtasksCount, phaseProgressPct, taskCalendar, showAddTask, setShowAddTask, newTaskTitle, setNewTaskTitle, newTaskAssignees, setNewTaskAssignees, newTaskStatus, setNewTaskStatus, newTaskPriority, setNewTaskPriority, newTaskDue, setNewTaskDue, newTaskStart, setNewTaskStart, newTaskQuantity, setNewTaskQuantity, taskOptions, toggleSubtask, handleAddTask, handleDeleteTask, handleQuickChangeStatus, handleQuickPatchPhase, canManagePhases, pct} = model;
  const pinnedTaskIds = useSidebarPinStore(s => s.pinnedIds);
  const canOperateClosing = canCloseOrCancelTask(hub.profile, { isPhasePic: Boolean(activePhase?.isPhasePic) });
  const [phaseHeaderEdit, setPhaseHeaderEdit] = useState<'dates' | 'people' | null>(null);
  const phaseDatesBtnRef = useRef<HTMLButtonElement>(null);
  const phaseLeadBtnRef = useRef<HTMLButtonElement>(null);

  const [splitPct, setSplitPct] = useState(58);
  const [subtaskQuickEdit, setSubtaskQuickEdit] = useState<{
    id: string;
    field: 'qty' | 'title' | 'assignees' | 'priority' | 'due';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const subtaskAnchorRef = useRef<HTMLElement | null>(null);
  subtaskAnchorRef.current = subtaskQuickEdit?.anchorEl || null;

  const updateSubtaskRecord = async (subId: string, record: any, patch: Record<string, unknown>, successMsg: string) => {
    const isCs = subId.startsWith('cs-');
    const isPs = subId.startsWith('ps-');
    const table = isCs ? 'campaign_subtasks' : isPs ? 'project_subtasks' : 'tasks';
    const rawId = isCs || isPs ? subId.slice(3) : (record?.id || subId);
    const { error } = await supabase.from(table).update(patch).eq('id', rawId);
    if (error) {
      toast.error(isEn ? 'Failed to update task' : 'Lỗi cập nhật đầu việc');
      return;
    }
    await hub.refresh();
    toast.success(successMsg);
  };
  const [resizing, setResizing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!resizing) return;
    const onMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const pctValue = (offsetX / rect.width) * 100;
      if (pctValue >= 28 && pctValue <= 72) {
        setSplitPct(pctValue);
      }
    };
    const onMouseUp = () => {
      setResizing(false);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, [resizing]);

  const commentTracking = useTaskCommentCounts(isDetailOpen ? currentPhaseSubtasks.map(task=>task.id) : [],hub.profile?.id);
  if (!currentEntity) return null;
  if (!activePhase) return null;
  return (<>
{isDetailOpen && activePhase && (
          <div className="space-y-3 animate-in fade-in duration-300">

            {/* Top Detail Bar with Back Arrow action and Collapse details (REQ-TOT-02 / Slide 2) */}
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 bg-primary/5 dark:bg-primary/10 px-3 py-2 rounded-[8px]">
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="inline-grid place-items-center self-stretch min-h-[38px] w-8 rounded-[8px] bg-[#002e6d] hover:bg-[#002250] text-white border border-[#002e6d] dark:bg-primary dark:hover:bg-blue-800 dark:text-white shadow-2xs transition-colors cursor-pointer"
                title={isEn ? "Back to all phases" : "Quay lại tổng quan các chặng"}
                aria-label={isEn ? "Back" : "Quay lại"}
              >
                <ArrowLeft size={15} />
              </button>

              {(() => {
                const phasePics = activePhase.members.filter(m => m.role === 'pic');
                const phaseSubs = activePhase.members.filter(m => m.role === 'sub_pic');
                const phaseStart = activePhase.start_date || currentEntity?.start_date;
                const phaseDue = activePhase.due_date || currentEntity?.due_date;
                const primaryLead = phasePics[0];
                const canEditHeader = Boolean(canManagePhases || activePhase?.isPhasePic);
                return (
                  <div className="grid gap-1 min-w-0">
                    <div className="grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0 max-w-full overflow-hidden">
                      <InlineDirectText
                        value={String(activePhase.title || '').replace(/^\s*\d+\.\s*/, '').trim() || activePhase.title}
                        displayText={activePhase.name}
                        canEdit={canEditHeader}
                        title={canEditHeader ? (isEn ? 'Click to edit phase name' : 'Bấm để sửa tên chặng') : activePhase.name}
                        className="text-xs font-bold text-gray-900 dark:text-white truncate max-w-full"
                        inputClassName="text-xs font-bold"
                        onSave={(nextTitle) =>
                          handleQuickPatchPhase(
                            activePhase,
                            { title: nextTitle },
                            isEn ? 'Phase title updated' : 'Đã cập nhật tên chặng'
                          )
                        }
                      />
                      {(activePhase.desc || canEditHeader) && (
                        <>
                          <span className="text-xs text-gray-400 dark:text-slate-500">|</span>
                          <InlineDirectText
                            value={activePhase.desc || ''}
                            displayText={activePhase.desc || (isEn ? '+ Add description...' : '+ Thêm mô tả...')}
                            canEdit={canEditHeader}
                            title={canEditHeader ? (isEn ? 'Click to edit description' : 'Bấm để sửa mô tả') : activePhase.desc}
                            className={`text-[11px] truncate max-w-full ${
                              activePhase.desc
                                ? 'font-normal text-gray-500 dark:text-slate-400'
                                : 'italic text-gray-400 dark:text-slate-500'
                            }`}
                            inputClassName="text-[11px]"
                            onSave={(nextDesc) =>
                              handleQuickPatchPhase(
                                activePhase,
                                { description: nextDesc },
                                isEn ? 'Phase description updated' : 'Đã cập nhật mô tả chặng'
                              )
                            }
                          />
                        </>
                      )}
                    </div>

                    <div className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
                      <button
                        ref={phaseDatesBtnRef}
                        type="button"
                        disabled={!canEditHeader}
                        onClick={() => { if (canEditHeader) setPhaseHeaderEdit(phaseHeaderEdit === 'dates' ? null : 'dates'); }}
                        title={canEditHeader ? (isEn ? 'Click to edit phase deadline' : 'Bấm để sửa hạn chặng') : undefined}
                        className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-medium text-gray-600 dark:text-slate-300 rounded-[5px] px-1.5 py-0.5 -mx-1.5 transition-colors ${
                          canEditHeader ? 'hover:text-primary dark:hover:text-blue-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <Clock size={11} className="text-gray-400 dark:text-slate-400" />
                        <span>{displayDate(phaseStart)} – {displayDate(phaseDue)}</span>
                      </button>
                      {phaseHeaderEdit === 'dates' && (
                        <InlineDatePopover
                          anchorRef={phaseDatesBtnRef}
                          startDate={phaseStart}
                          endDate={phaseDue}
                          mode="range"
                          onSave={(nextStart, nextEnd) =>
                            handleQuickPatchPhase(
                              activePhase,
                              { start_date: nextStart || null, due_date: nextEnd || null },
                              isEn ? 'Phase dates updated' : 'Đã cập nhật lịch chặng'
                            )
                          }
                          onClose={() => setPhaseHeaderEdit(null)}
                        />
                      )}

                      <button
                        ref={phaseLeadBtnRef}
                        type="button"
                        disabled={!canEditHeader}
                        onClick={() => { if (canEditHeader) setPhaseHeaderEdit(phaseHeaderEdit === 'people' ? null : 'people'); }}
                        title={canEditHeader ? (isEn ? 'Click to change PIC / Sub-PIC' : 'Bấm để đổi PIC / Sub-PIC') : (phasePics.map(p => p.name).join(' · ') || 'PIC')}
                        className={`grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-[6px] border shadow-2xs ${
                          canEditHeader ? 'cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all' : 'cursor-default'
                        } ${
                          isCampaign
                            ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/60'
                            : 'bg-violet-50/90 dark:bg-violet-950/40 border-violet-200/80 dark:border-violet-800/60'
                        }`}
                      >
                        {phasePics.length > 1 ? (
                          <div className="grid grid-flow-col auto-cols-max items-center -space-x-1.5">
                            {phasePics.map(lead => (
                              <div key={lead.id} className="w-4 h-4 rounded-full border border-white dark:border-slate-900 overflow-hidden shadow-2xs">
                                <Avatar name={lead.name} src={lead.avatar_url || undefined} className="w-full h-full text-[8px]" />
                              </div>
                            ))}
                          </div>
                        ) : primaryLead ? (
                          <div className="w-4 h-4 rounded-full overflow-hidden shadow-xs">
                            <Avatar name={primaryLead.name} src={primaryLead.avatar_url || undefined} className="w-full h-full text-[8px]" />
                          </div>
                        ) : (
                          <div className={`w-4 h-4 rounded-full grid place-items-center text-[9px] font-bold text-white shadow-xs ${
                            isCampaign ? 'bg-gradient-to-tr from-amber-500 to-orange-500' : 'bg-gradient-to-tr from-violet-600 to-purple-600'
                          }`}>
                            <User size={10} />
                          </div>
                        )}
                        <span className={`text-[9px] font-medium px-1.5 py-0.5 rounded-[6px] ${
                          isCampaign ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300' : 'bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300'
                        }`}>
                          Lead
                        </span>
                      </button>

                      {phaseSubs.length > 0 && (
                        <div
                          role={canEditHeader ? 'button' : undefined}
                          tabIndex={canEditHeader ? 0 : undefined}
                          onClick={() => { if (canEditHeader) setPhaseHeaderEdit(phaseHeaderEdit === 'people' ? null : 'people'); }}
                          onKeyDown={(e) => {
                            if (canEditHeader && (e.key === 'Enter' || e.key === ' ')) {
                              e.preventDefault();
                              setPhaseHeaderEdit(phaseHeaderEdit === 'people' ? null : 'people');
                            }
                          }}
                          title={canEditHeader ? (isEn ? 'Click to edit PIC / Sub-PIC' : 'Bấm để chỉnh sửa PIC / Sub-PIC') : undefined}
                          className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 ${canEditHeader ? 'cursor-pointer hover:opacity-90' : ''}`}
                        >
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-[5px] bg-sky-100/80 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300">
                            SUB ({phaseSubs.length})
                          </span>
                          <div className="inline-grid grid-flow-col auto-cols-max items-center -space-x-1.5">
                            {phaseSubs.map(sub => (
                              <div
                                key={sub.id}
                                title={`${sub.name} ${isEn ? '(Sub-PIC)' : '(Sub-PIC)'}`}
                                className="w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 grid place-items-center shadow-2xs hover:scale-110 hover:z-10 transition-transform overflow-hidden"
                              >
                                <Avatar name={sub.name} src={sub.avatar_url || undefined} className="w-full h-full text-[8px]" />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {phaseHeaderEdit === 'people' && (
                        <InlinePeoplePopover
                          anchorRef={phaseLeadBtnRef}
                          title={isEn ? 'Phase PIC / Sub-PIC' : 'PIC / Sub-PIC chặng'}
                          multiple
                          showPrimarySubRoles
                          entityKind={isCampaign ? 'campaign' : 'project'}
                          people={(model.taskPeople || []).map((person: any) => ({
                            id: person.id,
                            name: person.name,
                            avatar_url: person.avatar_url,
                            departmentName: person.departments?.name,
                          }))}
                          selectedIds={phasePics.map(m => String(m.id))}
                          subSelectedIds={phaseSubs.map(m => String(m.id))}
                          onSave={() => {}}
                          onSaveRoles={(nextPicIds, nextSubIds) =>
                            handleQuickPatchPhase(
                              activePhase,
                              { pic_ids: nextPicIds, sub_pic_ids: nextSubIds },
                              isEn ? 'Phase members updated' : 'Đã cập nhật nhân sự chặng'
                            )
                          }
                          onClose={() => setPhaseHeaderEdit(null)}
                        />
                      )}
                    </div>
                  </div>
                );
              })()}

              <button
                onClick={() => setIsDetailOpen(false)}
                className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 inline-grid grid-flow-col auto-cols-max items-center gap-1 font-semibold transition-colors justify-self-end"
              >
                <X size={14} /> <span className="hidden sm:inline">{isEn ? 'Collapse details' : 'Thu gọn chi tiết'}</span>
              </button>
            </div>

            {/* Split Columns: Cột Trái (Gate Checklist) & Cột Phải (Đầu việc) with interactive drag resizer */}
            <div
              ref={containerRef}
              style={{ '--split-pct': `${splitPct}%` } as React.CSSProperties}
              className="grid grid-cols-1 lg:grid-cols-[var(--split-pct,50%)_auto_minmax(0,1fr)] items-stretch gap-0 relative"
            >

              {/* Left Column (Gate Checklist) */}
              <div className="w-full lg:min-w-[320px] min-w-0 min-h-full grid grid-cols-1">
                <WorkflowGateChecklist model={model}/>
              </div>

              {/* Middle Resizer Handle */}
              <div
                onMouseDown={() => setResizing(true)}
                className={`hidden lg:grid place-items-center w-5 -mx-2.5 z-20 cursor-col-resize group relative select-none ${
                  resizing ? 'cursor-col-resize' : ''
                }`}
                title={isEn ? "Drag to resize panels" : "Kéo để co giãn các bảng"}
              >
                <div className={`w-1 h-14 rounded-full transition-all duration-200 ${
                  resizing
                    ? 'bg-primary ring-4 ring-primary/20 scale-y-110'
                    : 'bg-gray-300 dark:bg-slate-600 group-hover:bg-primary group-hover:scale-y-105'
                }`} />
              </div>

              {/* Right Column: Quản Lý Đầu Việc Kỹ Thuật (Subtasks) của chặng */}
              <div className="w-full lg:min-w-[300px] min-w-0 mt-4 lg:mt-0 min-h-full grid grid-cols-1">
                <div className="w-full h-full p-4 rounded-[8px] bg-slate-50 dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700 grid grid-rows-[minmax(0,1fr)_auto] content-between space-y-3">
                <div>
                  {/* Column Header */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-gray-200 dark:border-slate-700/80 pb-2.5 mb-2.5">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-gray-900 dark:text-white inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                        <Code2 size={15} className={isCampaign ? 'text-amber-500' : 'text-violet-600 dark:text-violet-400'} />
                        {isEn ? 'Tasks in Phase' : 'Task in Phase'} ({doneSubtasksCount}/{totalSubtasksCount})
                      </h4>
                    </div>

                    <div className="grid grid-flow-col auto-cols-max items-center gap-2">
                      <span className="text-xs font-bold text-primary">{pct(phaseProgressPct)}</span>
                      <button
                        type="button"
                        disabled={!activePhase.can_edit_tasks || hub.busy || ['completed','cancelled'].includes(activePhase.status)}
                        onClick={() => { if (!showAddTask) { setNewTaskStart(taskCalendar.start); setNewTaskDue(taskCalendar.due); } setShowAddTask(!showAddTask); }}
                        className={`px-2.5 py-1.5 rounded-[8px] text-[11px] font-bold grid grid-flow-col auto-cols-max items-center gap-1 transition-all shadow-xs cursor-pointer bg-[#002e6d] hover:bg-[#002250] text-white disabled:opacity-50 ${
                          isCampaign
                            ? 'dark:bg-amber-500 dark:hover:bg-amber-600'
                            : 'dark:bg-violet-600 dark:hover:bg-violet-700'
                        }`}
                        title={isEn ? '+ Add Phase Task' : '+ Thêm Task của Phase'}
                      >
                        <span>{isEn ? '+ Add Phase Task' : '+ Thêm Task của Phase'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline Add Task Form */}
                  {showAddTask && (
                    <form onSubmit={handleAddTask} className="p-3.5 rounded-[8px] border border-blue-200 dark:border-blue-900/50 bg-blue-50/40 dark:bg-slate-800/90 mb-3 space-y-3 animate-in fade-in zoom-in-95">
                      <div className="grid grid-flow-col auto-cols-max items-center justify-between w-full">
                        <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                          {isEn ? '+ Add Phase Task' : '+ Thêm Task của Phase'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAddTask(false)}
                          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-0.5 justify-self-end cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>

                      {/* Row 1: Task Title Input */}
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={e => setNewTaskTitle(e.target.value)}
                        placeholder={isEn ? 'Enter task title...' : 'Nhập tên đầu việc...'}
                        autoFocus
                        className="w-full text-xs p-2.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:border-blue-500"
                      />

                      {/* Row 2: 4 Equal Columns (PIC, Start Date, Due Date, Quantity), each 38px height */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 items-end">
                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate">
                            {isEn ? 'Assignee' : 'Chọn PIC task...'}
                          </label>
                          <MultiSelect
                            options={taskOptions}
                            value={newTaskAssignees}
                            onChange={(ids: string[]) => setNewTaskAssignees(ids)}
                            placeholder={isEn ? 'Select task PICs...' : 'Chọn PIC task...'}
                            buttonClassName="!h-[38px] !min-h-[38px] !py-1 !px-2.5 !text-xs !rounded-[8px] !border-gray-200 dark:!border-slate-700"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate" htmlFor="workflow-task-start">
                            {isEn ? 'Start date' : 'Ngày bắt đầu'}
                          </label>
                          <WorkflowDateField
                            id="workflow-task-start"
                            value={newTaskStart}
                            onChange={setNewTaskStart}
                            minDate={taskCalendar.start}
                            maxDate={newTaskDue || taskCalendar.due}
                            className="!h-[38px] !p-2 !rounded-[8px] !text-xs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate" htmlFor="workflow-task-due">
                            {isEn ? 'Due date' : 'Hạn chót'}
                          </label>
                          <WorkflowDateField
                            id="workflow-task-due"
                            value={newTaskDue}
                            onChange={setNewTaskDue}
                            minDate={newTaskStart || taskCalendar.start}
                            maxDate={taskCalendar.due}
                            className="!h-[38px] !p-2 !rounded-[8px] !text-xs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate">
                            {isEn ? 'Quantity' : 'Số lượng'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={newTaskQuantity}
                            onChange={e => setNewTaskQuantity(e.target.value)}
                            placeholder={isEn ? 'Qty / Amount' : 'SL / Số lượng'}
                            className="w-full h-[38px] text-xs px-2.5 py-1.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      {/* Row 3: Task Status */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate">
                            {isEn ? 'Priority' : 'Độ ưu tiên'}
                          </label>
                          <select
                            value={newTaskPriority}
                            onChange={e => setNewTaskPriority(e.target.value)}
                            className="w-full h-[38px] text-xs px-2.5 py-1.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:border-blue-500 cursor-pointer"
                          >
                            <option value="low">{isEn ? 'Low' : 'Thấp'}</option>
                            <option value="medium">{isEn ? 'Medium' : 'Trung bình'}</option>
                            <option value="high">{isEn ? 'High' : 'Cao'}</option>
                            <option value="urgent">{isEn ? 'Urgent' : 'Khẩn cấp'}</option>
                          </select>
                        </div>
                        <div className="min-w-0">
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-slate-300 mb-1 truncate">
                            {isEn ? 'Initial status' : 'Trạng thái ban đầu'}
                          </label>
                          <select
                            value={newTaskStatus}
                            onChange={e => {
                              const next = e.target.value as WorkflowTaskStatus;
                              if (!canOperateClosing && isRestrictedClosingStatus(next)) return;
                              setNewTaskStatus(next);
                            }}
                            className="w-full h-[38px] text-xs px-2.5 py-1.5 rounded-[8px] border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:border-blue-500 cursor-pointer"
                          >
                            {(Object.keys(WORKFLOW_STATUS_CONFIG) as WorkflowTaskStatus[]).map(st => {
                              const restricted = !canOperateClosing && isRestrictedClosingStatus(st);
                              return (
                                <option key={st} value={st} disabled={restricted}>
                                  {isEn ? WORKFLOW_STATUS_LABELS_EN[st] : (WORKFLOW_STATUS_LABELS_VI[st] || WORKFLOW_STATUS_CONFIG[st].label)}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      <p className="text-[10px] text-gray-500 dark:text-slate-400">
                        {isEn ? 'Dates inherit the phase calendar within the Project/Campaign range.' : 'Lịch tự lấy từ chặng, nằm trong khoảng ngày của Project/Campaign.'}
                      </p>

                      <div className="grid grid-flow-col auto-cols-max items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAddTask(false)}
                          className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer"
                        >
                          {isEn ? 'Cancel' : 'Hủy'}
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-[8px] bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                        >
                          {isEn ? 'Save task' : 'Lưu đầu việc'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Subtasks List */}
                  <div className="space-y-2">
                    {currentPhaseSubtasks.length === 0 ? (
                      <div className="text-center py-8 text-xs text-gray-400">
                        {isEn ? 'No tasks in this phase yet. Click "Add task" to create the first one.' : 'Chưa có đầu việc nào trong giai đoạn này. Bấm "Thêm task" để tạo đầu việc đầu tiên.'}
                      </div>
                    ) : (
                      currentPhaseSubtasks.map((s) => {
                        const done = s.status === 'completed';
                        const isPinned = pinnedTaskIds.includes(String(s.id));
                        const qty = (s.record as any)?.custom_fields?.quantity 
                          ?? s.record?.quantity 
                          ?? (s.record as any)?.custom_fields?.base_quantity 
                          ?? s.record?.base_quantity 
                          ?? s.record?.deliverable_quantity;
                        const hasQty = Boolean(qty) && Number(qty) > 0;
                        const commentCount = commentTracking.counts[s.id]?.count ?? 0;

                        const rawAssigneeIds: (string|number)[] = [
                          ...(s.record?.assignee_id ? [s.record.assignee_id] : []),
                          ...(((s.record as any)?.custom_fields?.assignee_ids as (string|number)[]) || [])
                        ];
                        const uniqueAssigneeIds = Array.from(new Set(rawAssigneeIds.map(String)));
                        const assignees = uniqueAssigneeIds.map(id => {
                          const found = (hub.people || []).find((p: any) => String(p.id) === id);
                          if (found) return found;
                          if (String(s.record?.assignee_id) === id && s.record?.assignee) return s.record.assignee;
                          return { id, name: `User #${id}` };
                        });
                        return (
                          <div
                            key={s.id}
                            onClick={() => openTaskDetails(s.record)}
                            className={`p-2.5 rounded-[8px] border transition-all grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center justify-between gap-2 group group/task relative cursor-pointer ${
                              'z-10'
                            } ${
                              done
                                ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                                : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/60'
                            }`}
                          >
                            {/* Left: Checkbox + Status Hexagon + Quantity badge + Title + Comment Preview */}
                            <div className={`grid ${commentCount > 0 ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[auto_minmax(0,1fr)]'} items-center gap-2 min-w-0 overflow-hidden`}>
                              <div onClick={(e) => e.stopPropagation()} className="inline-grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                                <input
                                  type="checkbox"
                                  disabled={(done ? !s.canComplete : !s.canComplete) || hub.busy}
                                  checked={done}
                                  onChange={() => {
                                    if (!canOperateClosing) return;
                                    toggleSubtask(s.id);
                                  }}
                                  className="rounded text-blue-600 focus:ring-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                                  title={!canOperateClosing ? (isEn ? 'Only Admin / Manager / Leader / Phase PIC can complete tasks' : 'Chỉ Admin / Manager / Leader / PIC Phase mới được thao tác Hoàn thành') : (isEn ? 'Mark completed' : 'Đánh dấu hoàn thành')}
                                />

                                <WorkflowStatusPicker iconOnly allowClosingOverride={Boolean(s.canComplete)} qaOnly={!s.canEdit && Boolean(s.canSubmitQa)} status={s.record.status} stage={s.status} disabled={!(s.canEdit || s.canSubmitQa) || hub.busy || (!s.canComplete && (isRestrictedClosingStatus(s.status) || isRestrictedClosingStatus(s.record.status)))} onChange={async stage=>{await handleQuickChangeStatus(s.id,stage);}} />

                                {/* Quantity Badge */}
                                {hasQty && (
                                  <InlineDirectText
                                    value={String(qty)}
                                    displayText={`SL: ${qty}`}
                                    inputType="number"
                                    minNumber={0}
                                    canEdit={Boolean(s.canEdit && !hub.busy)}
                                    disableOnMobile
                                    title={s.canEdit ? (isEn ? 'Click to edit quantity (Enter = Save, Esc = Cancel)' : 'Bấm để sửa số lượng (Enter = Lưu, Esc = Hủy)') : undefined}
                                    className="text-[11px] font-bold whitespace-nowrap text-emerald-600 dark:text-emerald-400 shrink-0"
                                    inputClassName="!w-14 !min-w-0 text-[10px] font-bold px-1 py-0.5"
                                    onSave={(nextVal) => {
                                      const num = Math.max(0, Number(nextVal || 0));
                                      const nextCustomFields = { ...((s.record as any)?.custom_fields || {}), quantity: num };
                                      return updateSubtaskRecord(s.id, s.record, { custom_fields: nextCustomFields }, isEn ? 'Quantity updated' : 'Đã cập nhật số lượng');
                                    }}
                                  />
                                )}
                              </div>

                              {/* Task Title */}
                              {s.canEdit && !hub.busy ? (
                                <InlineDirectText
                                  value={s.title}
                                  canEdit
                                  disableOnMobile
                                  title={isEn ? `${s.title} (Click to edit, Enter = Save, Esc = Cancel)` : `${s.title} (Bấm để sửa, Enter = Lưu, Esc = Hủy)`}
                                  className={`text-xs truncate min-w-0 max-w-full ${done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'}`}
                                  inputClassName="text-xs font-medium"
                                  onSave={(nextTitle) => updateSubtaskRecord(s.id, s.record, { title: nextTitle }, isEn ? 'Task title updated' : 'Đã cập nhật tên đầu việc')}
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openTaskDetails(s.record)}
                                  className={`text-left text-xs truncate hover:text-primary transition-colors cursor-pointer min-w-0 ${
                                    done ? 'line-through text-gray-400 dark:text-gray-500' : 'font-medium text-gray-900 dark:text-white'
                                  }`}
                                  title={s.title}
                                >
                                  {s.title}
                                </button>
                              )}

                              {/* Comment preview popover - only render if comments exist */}
                              {commentCount > 0 && (
                                <CommentPreviewPopover
                                  entityType={s.id.startsWith('cs-') ? 'campaign_subtask' : s.id.startsWith('ps-') ? 'project_subtask' : 'task'}
                                  entityId={s.id.startsWith('cs-') || s.id.startsWith('ps-') ? s.id.slice(3) : (s.record?.id || s.id)}
                                  entityTitle={s.title}
                                  count={commentCount}
                                  onOpenFull={() => openTaskComments(s.record)}
                                />
                              )}
                            </div>

                            {/* Right: Assignees (Avatar Stack only), Due date & Actions */}
                            <div className="grid grid-flow-col auto-cols-max items-center shrink-0 self-end sm:self-auto ml-6 sm:ml-0 gap-1.5">
                              {/* Basic Info: PIC Avatar Stack & Due date */}
                              <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
                                {/* PIC Avatar Stack (Avatar only, no text label to prevent overflow) */}
                                <button
                                  type="button"
                                  disabled={!s.canEdit || hub.busy}
                                  onClick={(e) => {
                                    if (!s.canEdit) return;
                                    e.stopPropagation();
                                    setSubtaskQuickEdit({ id: s.id, field: 'assignees', anchorEl: e.currentTarget });
                                  }}
                                  className={`inline-grid place-items-center ${s.canEdit ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 rounded-full transition-all' : 'cursor-default'}`}
                                  title={s.canEdit ? (isEn ? 'Click to assign' : 'Bấm để giao người thực hiện') : (assignees.length > 0 ? assignees.map(a => a.name).join(', ') : (isEn ? 'Unassigned' : 'Chưa giao PIC'))}
                                >
                                  {assignees.length > 0 ? (
                                    <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5 items-center p-0.5 rounded-full bg-gray-100/70 dark:bg-slate-700/60 border border-gray-200/60 dark:border-slate-600/60 shadow-2xs">
                                      {assignees.map((a, aIdx) => (
                                        <Avatar
                                          key={a.id || aIdx}
                                          name={a.name}
                                          src={a.avatar_url || undefined}
                                          className="w-5 h-5 text-[8px] rounded-full shrink-0 border-2 border-white dark:border-slate-800 shadow-2xs"
                                        />
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="w-5 h-5 rounded-full grid place-items-center bg-gray-100 dark:bg-slate-700 text-gray-400 border border-dashed border-gray-300 dark:border-slate-600 shadow-2xs">
                                      <User size={10} />
                                    </span>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={!s.canEdit || hub.busy}
                                  onClick={(e) => {
                                    if (!s.canEdit) return;
                                    e.stopPropagation();
                                    setSubtaskQuickEdit({ id: s.id, field: 'priority', anchorEl: e.currentTarget });
                                  }}
                                  title={s.canEdit ? (isEn ? 'Click to change priority' : 'Bấm để đổi ưu tiên') : undefined}
                                  className={`px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold capitalize select-none shrink-0 ${s.canEdit ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all' : 'cursor-default'} ${priorityClass(s.record?.priority || (s as any).priority || 'medium')}`}
                                >
                                  {s.record?.priority || (s as any).priority || 'medium'}
                                </button>

                                {(s.due_date || s.canEdit) && (
                                  <button
                                    type="button"
                                    disabled={!s.canEdit || hub.busy}
                                    onClick={(e) => {
                                      if (!s.canEdit) return;
                                      e.stopPropagation();
                                      setSubtaskQuickEdit({ id: s.id, field: 'due', anchorEl: e.currentTarget });
                                    }}
                                    title={s.canEdit ? (isEn ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                                    className={`hidden sm:grid grid-flow-col auto-cols-max items-center gap-0.5 text-[9px] text-gray-400 rounded-[5px] px-1 py-0.5 ${s.canEdit ? 'cursor-pointer hover:text-primary dark:hover:text-blue-300 hover:bg-slate-100/80 dark:hover:bg-slate-700/60 transition-colors' : ''}`}
                                  >
                                    <Calendar size={10} />
                                    <span>{s.due_date ? displayDate(s.due_date) : (isEn ? 'Set date' : 'Đặt ngày')}</span>
                                  </button>
                                )}
                              </div>

                              {/* Actions (Pin, Edit, Delete): collapses to 0 width when idle (sitting flush right), expands on hover pushing info left */}
                              <div
                                className={`grid grid-flow-col auto-cols-max items-center overflow-hidden transition-all duration-300 ease-in-out shrink-0 ${
                                  isPinned
                                    ? 'max-w-[32px] opacity-100 pl-1.5 group-hover:max-w-[120px] group-hover/task:max-w-[120px] focus-within:max-w-[120px]'
                                    : 'max-w-0 opacity-0 pl-0 group-hover:max-w-[120px] group-hover:opacity-100 group-hover:pl-1.5 group-hover/task:max-w-[120px] group-hover/task:opacity-100 group-hover/task:pl-1.5 focus-within:max-w-[120px] focus-within:opacity-100 focus-within:pl-1.5'
                                }`}
                              >
                                <div className="grid grid-flow-col auto-cols-max items-center gap-0.5 shrink-0">
                                  <TaskPinButton taskId={s.id} size={12} className="!p-1" />
                                  {/* Edit Action */}
                                  <button
                                    type="button"
                                    disabled={!s.canEdit || hub.busy}
                                    onClick={(e) => { e.stopPropagation(); openTaskDetails(s.record); }}
                                    className="p-1 rounded-lg text-gray-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors cursor-pointer disabled:hidden shrink-0"
                                    title={isEn ? 'Edit task' : 'Chỉnh sửa đầu việc'}
                                  >
                                    <Edit3 size={12} />
                                  </button>

                                  {/* Delete Action */}
                                  <button
                                    type="button"
                                    disabled={!s.canEdit || hub.busy}
                                    onClick={(e) => handleDeleteTask(s.id, e)}
                                    className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:hidden shrink-0"
                                    title={isEn ? 'Delete task' : 'Xóa đầu việc'}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            </div>
          </div>
        )}
      {(() => {
        if (!subtaskQuickEdit) return null;
        const target = currentPhaseSubtasks.find((item) => item.id === subtaskQuickEdit.id);
        if (!target) return null;
        const closePopover = () => setSubtaskQuickEdit(null);

        if (subtaskQuickEdit.field === 'priority') {
          return (
            <InlinePriorityPopover
              key={`${target.id}-${subtaskQuickEdit.field}`}
              anchorRef={subtaskAnchorRef}
              value={target.record?.priority || (target as any).priority || 'medium'}
              align="right"
              onSelect={(nextPriority) => updateSubtaskRecord(target.id, target.record, { priority: nextPriority }, isEn ? 'Priority updated' : 'Đã cập nhật độ ưu tiên')}
              onClose={closePopover}
            />
          );
        }
        if (subtaskQuickEdit.field === 'due') {
          return (
            <InlineDatePopover
              key={`${target.id}-${subtaskQuickEdit.field}`}
              anchorRef={subtaskAnchorRef}
              startDate={target.due_date}
              endDate={target.due_date}
              mode="single"
              align="right"
              onSave={(_s, nextEnd) => updateSubtaskRecord(target.id, target.record, { due_date: nextEnd || null }, isEn ? 'Due date updated' : 'Đã cập nhật hạn chót')}
              onClose={closePopover}
            />
          );
        }
        if (subtaskQuickEdit.field === 'assignees') {
          const picOnlyIds = target.record?.assignee_id ? [String(target.record.assignee_id)] : [];
          const subOnlyIds = Array.from(
            new Set(
              (((target.record as any)?.custom_fields?.assignee_ids as (string | number)[]) || [])
                .map(String)
                .filter((id) => !picOnlyIds.includes(id))
            )
          );
          return (
            <InlinePeoplePopover
              key={`${target.id}-${subtaskQuickEdit.field}`}
              anchorRef={subtaskAnchorRef}
              title={isEn ? 'Assignees' : 'Người thực hiện'}
              multiple
              showPrimarySubRoles
              entityKind={model.currentEntity?.entity_type === 'campaign' ? 'campaign' : 'project'}
              align="right"
              people={(model.taskPeople || []).map((person: any) => ({
                id: person.id,
                name: person.name,
                avatar_url: person.avatar_url,
                departmentName: person.departments?.name,
              }))}
              selectedIds={picOnlyIds}
              subSelectedIds={subOnlyIds}
              onSave={() => {}}
              onSaveRoles={(picIds, subIds) => {
                const primaryId = picIds[0] ? Number(picIds[0]) : null;
                const combinedSubs = Array.from(
                  new Set([...picIds.slice(1), ...subIds].map(Number).filter((n) => Number.isFinite(n) && n !== primaryId))
                );
                const nextCustomFields = {
                  ...((target.record as any)?.custom_fields || {}),
                  assignee_ids: primaryId != null ? [primaryId, ...combinedSubs] : combinedSubs,
                };
                return updateSubtaskRecord(
                  target.id,
                  target.record,
                  { assignee_id: primaryId, custom_fields: nextCustomFields },
                  isEn ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC'
                );
              }}
              onClose={closePopover}
            />
          );
        }
        return null;
      })()}
  </>);
}
