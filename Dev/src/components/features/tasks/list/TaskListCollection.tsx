import { useState, useRef, type Dispatch, type SetStateAction } from 'react';
import { Search, MoreHorizontal, ChevronDown, ChevronRight } from '../../../common/icons';
import { TableSkeleton } from '../../../common/Skeleton';
import { StatusBadge } from '../../../common/StatusBadge';
import { QuickStatusDropdown } from '../../../common/QuickStatusDropdown';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlinePriorityPopover } from '../../../common/QuickEditPopovers';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../../../../lib/roleScope';
import { workAssignmentPeople } from '../../../../lib/workAccessScope';
import { Avatar } from '../../../common/Avatar';
import type { Task } from '../../../../hooks/useTasks';
import { useResizableColumns } from '../../../../hooks/useResizableColumns';
import { mapPriority } from './taskListPresentation';
import { useTranslation } from '../../../../i18n/translations';
import { displayDate } from '../../../../lib/workflowHub';
import { CommentPreviewPopover } from '../../../common/CommentPreviewPopover';
import { useTaskCommentCounts } from '../../../../hooks/useTaskCommentCounts';
import { useAuthStore } from '../../../../store/authStore';

type Props = {
  loading: boolean;
  filteredTasks: Task[];
  groupedTasks: Record<string, Task[]>;
  groupBy: string;
  collapsedGroups: string[];
  toggleGroup: (group: string) => void;
  selectedTasks: string[];
  setSelectedTasks: Dispatch<SetStateAction<string[]>>;
  toggleSelectTask: (id: string) => void;
  onOpenTask: (task: Task) => void;
  deletingIds: string[];
  onStatusChange?: (task: Task, nextStatus: string) => Promise<void> | void;
  onQuickUpdateTask?: (task: Task, patch: Record<string, unknown>, successMsg: string) => Promise<void> | void;
  people?: any[];
  picPhaseIds?: Set<string>;
};
export function TaskListCollection({loading, filteredTasks, groupedTasks, groupBy, collapsedGroups, toggleGroup, selectedTasks, setSelectedTasks, toggleSelectTask, onOpenTask, deletingIds, onStatusChange, onQuickUpdateTask, people = [], picPhaseIds}: Props) {
  const [quickEditCell, setQuickEditCell] = useState<{
    task: Task;
    field: 'assignee' | 'priority' | 'due';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const quickEditAnchorRef = useRef<HTMLElement | null>(null);
  quickEditAnchorRef.current = quickEditCell?.anchorEl || null;

  const canQuickEditTask = (task: Task) => {
    if (!onQuickUpdateTask || !profile) return false;
    if (isAdmin(profile) || isGlobalManager(profile) || isDepartmentLeader(profile)) return true;
    const myId = Number(profile.id);
    if (Number(task.created_by) === myId) return true;
    if (task.workflow_phase_id && picPhaseIds?.has(String(task.workflow_phase_id))) return true;
    return false;
  };
 const {lang, t} = useTranslation();
 const profile = useAuthStore(s => s.profile);
 const taskCommentCounts = useTaskCommentCounts(filteredTasks.map(t => t.id), profile?.id);
 const { widths: taskColWidths, startResize: startTaskColResize, tableRef: taskTableRef } = useResizableColumns({
   tableKey: 'tasks_table',
   initialWidths: [48, 95, 280, 160, 180, 160, 130, 110, 120, 52],
   minWidth: 40,
 });

 const allTaskStatusOptions = [
   { value: 'todo', label: lang === 'en' ? 'Todo' : 'Chưa bắt đầu', dotColor: 'bg-slate-400' },
   { value: 'planning', label: lang === 'en' ? 'Planning' : 'Lên kế hoạch', dotColor: 'bg-purple-500' },
   { value: 'in_progress', label: lang === 'en' ? 'In Progress' : 'Đang thực hiện', dotColor: 'bg-sky-500' },
   { value: 'in_review', label: lang === 'en' ? 'In Review' : 'Chờ duyệt', dotColor: 'bg-indigo-500' },
   { value: 'on_hold', label: lang === 'en' ? 'On Hold' : 'Tạm dừng', dotColor: 'bg-amber-500' },
   { value: 'done', label: lang === 'en' ? 'Completed' : 'Hoàn thành', dotColor: 'bg-emerald-500' },
 ];
 return (<div className="space-y-6 pb-12 pr-1">
      

      {loading ? (
        <div className="card-hub rounded-2xl p-2"><TableSkeleton rows={8} /></div>
      ) : filteredTasks.length === 0 ? (
        <div className="card-hub rounded-2xl p-16 text-center">
          <div className="task-list-empty-icon">
            <Search className="w-8 h-8 text-gray-400" />
          </div>
          <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-1">{t('tasks.noTasksFound')}</h3>
          <p className="text-gray-500 dark:text-gray-400 text-sm">{t('tasks.adjustFilters')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedTasks).map(([groupName, groupTasks]) => (
            <div key={groupName} className="card-hub rounded-2xl overflow-hidden">
              {groupBy !== 'none' && (
                <div 
                  className="task-list-group-header"
                  onClick={() => toggleGroup(groupName)}
                >
                  <div className="task-list-group-heading">
                    <button className="task-list-group-toggle">
                      {collapsedGroups.includes(groupName) ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
                    </button>
                    <h3 className="font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wide text-sm">{groupName}</h3>
                    <span className="task-list-group-count">{groupTasks.length} tasks</span>
                  </div>
                </div>
              )}
              {!collapsedGroups.includes(groupName) && (
                <>
                <div className="divide-y divide-gray-100 dark:divide-slate-700 xl:hidden">
                  {groupTasks.map(task => {
                    const isSubtask = Boolean((task as any).checklist_item_id || (task as any).parent_task_id || String(task.id).includes('::item:') || String(task.id).includes('-ci-'));
                    const isInPhase = Boolean(task.workflow_phase_id);
                    const commentCount = taskCommentCounts.counts[task.id]?.count ?? 0;
                    return (
                    <div key={task.id} className="px-3 py-3">
                      <div className="grid grid-cols-[minmax(0,max-content)_auto] items-center gap-1.5 min-w-0 max-w-full overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onOpenTask(task)}
                          className={
                            isSubtask
                              ? 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 min-w-0 text-left text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'
                              : 'grid grid-cols-[minmax(0,1fr)] items-center min-w-0 text-left text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'
                          }
                        >
                          {isSubtask && (
                            <span className="inline-grid grid-flow-col auto-cols-max items-center px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shrink-0">
                              Subtask
                            </span>
                          )}
                          <span className="block min-w-0 truncate">{task.title}</span>
                        </button>
                        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                          {isInPhase && (
                            <span
                              title={lang === 'en' ? 'Task inside Workflow Phase' : 'Task thuộc Phase trong Workflow'}
                              className="inline-grid grid-flow-col auto-cols-max items-center px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 shrink-0 whitespace-nowrap"
                            >
                              Phase
                            </span>
                          )}
                          {commentCount > 0 && (
                            <CommentPreviewPopover
                              entityType={task.id.startsWith('cs-') ? 'campaign_subtask' : task.id.startsWith('ps-') ? 'project_subtask' : 'task'}
                              entityId={task.id}
                              entityTitle={task.title}
                              count={commentCount}
                              onOpenFull={() => onOpenTask(task)}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenTask(task)}
                            aria-label={task.title}
                            className="grid place-items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer shrink-0"
                          >
                            <ChevronRight size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className="task-list-mobile-meta">
                        <span className="shrink-0">#{task.task_ref || task.id.split('-')[0]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="min-w-0 truncate">{task.assignee?.name || t('common.unassigned')}</span>
                      </p>
                      <div className="task-list-mobile-status" onClick={(e) => e.stopPropagation()}>
                        {onStatusChange ? (
                          <QuickStatusDropdown
                            currentStatus={task.status}
                            options={allTaskStatusOptions}
                            allowClosingOverride={Boolean(task.workflow_phase_id && picPhaseIds?.has(String(task.workflow_phase_id)))}
                            onSelect={(nextStatus) => onStatusChange(task, nextStatus)}
                          />
                        ) : (
                          <StatusBadge status={task.status} />
                        )}
                        <span className="min-w-0 truncate">{task.due_date ? `${t('common.due')} ${displayDate(task.due_date)}` : t('common.noDueDate')}</span>
                        {['High','Urgent'].includes(mapPriority(task.priority)) && <span className="ml-auto shrink-0 font-semibold text-red-600 dark:text-red-400">{mapPriority(task.priority)}</span>}
                      </div>
                    </div>
                  );})}
                </div>
                <div className="task-list-table-scroll hidden xl:block" role="region" aria-label={t('tasks.title')} tabIndex={0}>
                <table ref={taskTableRef} className="w-full task-list-table table-fixed text-left border-collapse">
                  <colgroup>
                    {taskColWidths.map((w, idx) => (
                      <col key={idx} style={{ width: `${w}px` }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700">
                      <th className="p-4 relative">
                        <input 
                          type="checkbox"
                          aria-label={`Chọn nhóm ${groupName}`}
                          checked={groupTasks.length > 0 && groupTasks.every(t => selectedTasks.includes(t.id))}
                          onChange={() => {
                            const allIds = groupTasks.map(t => t.id);
                            const allSelected = groupTasks.every(t => selectedTasks.includes(t.id));
                            if (allSelected) {
                              setSelectedTasks(selectedTasks.filter(id => !allIds.includes(id)));
                            } else {
                              const newSelected = new Set([...selectedTasks, ...allIds]);
                              setSelectedTasks(Array.from(newSelected));
                            }
                          }}
                          className="rounded border-gray-300 text-primary focus:ring-primary"
                        />
                        <div onMouseDown={(e) => startTaskColResize(0, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.ref')}</span>
                        <div onMouseDown={(e) => startTaskColResize(1, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.title')}</span>
                        <div onMouseDown={(e) => startTaskColResize(2, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('common.department') || 'Phòng ban'}</span>
                        <div onMouseDown={(e) => startTaskColResize(3, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.projectCampaign')}</span>
                        <div onMouseDown={(e) => startTaskColResize(4, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.assignee')}</span>
                        <div onMouseDown={(e) => startTaskColResize(5, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.status')}</span>
                        <div onMouseDown={(e) => startTaskColResize(6, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.priority')}</span>
                        <div onMouseDown={(e) => startTaskColResize(7, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 text-sm font-medium text-gray-500 dark:text-gray-400 relative">
                        <span className="truncate block">{t('tasks.col.dueDate')}</span>
                        <div onMouseDown={(e) => startTaskColResize(8, e)} onClick={(e) => e.stopPropagation()} className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-5 grid place-items-center cursor-col-resize z-20 group/handle" title="Kéo để chỉnh độ rộng"><div className="w-[2px] h-3 rounded-full bg-gray-300/90 dark:bg-slate-600 group-hover/handle:bg-primary group-hover/handle:h-4 transition-all" /></div>
                      </th>
                      <th className="p-4 relative text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {groupTasks.map((task) => {
                      const isSubtask = Boolean((task as any).checklist_item_id || (task as any).parent_task_id || String(task.id).includes('::item:') || String(task.id).includes('-ci-'));
                      const isInPhase = Boolean(task.workflow_phase_id);
                      const commentCount = taskCommentCounts.counts[task.id]?.count ?? 0;
                      return (
                      <tr key={task.id} onClick={() => onOpenTask(task)} className={`task-list-row hover-row-effect group ${task.campaign?.name ? 'hover-row-campaign' : task.project?.name ? 'hover-row-project' : ''} ${deletingIds.includes(task.id) ? 'animate-fade-out' : ''}`} data-selected={selectedTasks.includes(task.id)} data-completed={['done', 'complete', 'completed'].includes((task.status || '').toLowerCase())}>
                        <td className="p-4 overflow-hidden">
                          <input 
                            type="checkbox"
                            aria-label={`Chọn ${task.title}`}
                            checked={selectedTasks.includes(task.id)}
                            onClick={(e) => e.stopPropagation()} onChange={() => toggleSelectTask(task.id)}
                            className="rounded border-gray-300 text-primary focus:ring-primary"
                          />
                        </td>
                        <td className="p-4 text-sm text-gray-500 dark:text-gray-400 font-medium overflow-hidden"><span className="truncate block">#{task.task_ref || task.id.split('-')[0]}</span></td>
                        <td className="p-4 overflow-hidden">
                          <div className="grid grid-cols-[minmax(0,max-content)_auto] items-center gap-1.5 min-w-0 max-w-full overflow-hidden">
                            <div className={isSubtask ? 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 min-w-0' : 'min-w-0'}>
                              {isSubtask && (
                                <span className="inline-grid grid-flow-col auto-cols-max items-center px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 shrink-0">
                                  Subtask
                                </span>
                              )}
                              <InlineDirectText
                                value={task.title}
                                canEdit={canQuickEditTask(task)}
                                disableOnMobile
                                title={canQuickEditTask(task) ? (lang === 'en' ? `${task.title} (Click to edit, Enter = Save, Esc = Cancel)` : `${task.title} (Bấm để sửa nhanh, Enter = Lưu, Esc = Hủy)`) : task.title}
                                className="task-list-row-title min-w-0 truncate max-w-full font-medium text-gray-900 dark:text-gray-100"
                                inputClassName="text-sm font-medium"
                                onSave={(nextTitle) => onQuickUpdateTask!(task, { title: nextTitle }, lang === 'en' ? 'Task title updated' : 'Đã cập nhật tiêu đề')}
                              />
                            </div>
                            {(isInPhase || commentCount > 0) && (
                              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
                                {isInPhase && (
                                  <span
                                    title={lang === 'en' ? 'Task inside Workflow Phase' : 'Task thuộc Phase trong Workflow'}
                                    className="inline-grid grid-flow-col auto-cols-max items-center px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 shrink-0 whitespace-nowrap"
                                  >
                                    Phase
                                  </span>
                                )}
                                {commentCount > 0 && (
                                  <CommentPreviewPopover
                                    entityType={task.id.startsWith('cs-') ? 'campaign_subtask' : task.id.startsWith('ps-') ? 'project_subtask' : 'task'}
                                    entityId={task.id}
                                    entityTitle={task.title}
                                    count={commentCount}
                                    onOpenFull={() => onOpenTask(task)}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-sm overflow-hidden">
                          {(() => {
                            // REQ-TOT-04 / Slide 3: Tracking phòng ban thụ hưởng (Target Department) mà team đang phục vụ
                            const targetDept = (task as any).target_department_name || task.project?.department?.name || task.campaign?.department?.name;
                            return targetDept ? (
                              <span className="inline-grid grid-flow-col auto-cols-max items-center px-2.5 py-0.5 rounded-[6px] text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/50 truncate max-w-full">
                                {targetDept}
                              </span>
                            ) : (
                              <span className="text-gray-400 dark:text-gray-500 truncate block">---</span>
                            );
                          })()}
                        </td>
                        <td className="p-4 text-sm overflow-hidden">
                          {task.project?.name ? (
                            <span className="task-list-project-badge truncate block"><span className="truncate">{task.project.name}</span></span>
                          ) : task.campaign?.name ? (
                            <span className="task-list-campaign-badge truncate block"><span className="truncate">{task.campaign.name}</span></span>
                          ) : (
                            <span className="text-gray-400 dark:text-gray-500 truncate block">---</span>
                          )}
                        </td>
                        <td className="p-4 overflow-hidden">
                          <button
                            type="button"
                            disabled={!canQuickEditTask(task)}
                            onClick={(e) => {
                              if (!canQuickEditTask(task)) return;
                              e.stopPropagation();
                              setQuickEditCell((prev) =>
                                prev && prev.task.id === task.id && prev.field === 'assignee'
                                  ? null
                                  : { task, field: 'assignee', anchorEl: e.currentTarget }
                              );
                            }}
                            title={canQuickEditTask(task) ? (lang === 'en' ? 'Click to change PIC / Sub-PIC' : 'Bấm để đổi PIC / Sub-PIC') : undefined}
                            className={`inline-grid grid-flow-col auto-cols-max items-center gap-2 max-w-full overflow-hidden rounded-[6px] px-1 -mx-1 py-0.5 ${canQuickEditTask(task) ? 'cursor-pointer hover:bg-blue-100/65 dark:hover:bg-sky-400/15 transition-colors' : 'cursor-default'}`}
                          >
                            {task.assignee ? (
                              <>
                                <Avatar name={task.assignee.name} src={task.assignee.avatar_url} />
                                <span className="text-sm text-gray-700 dark:text-gray-300 truncate">{task.assignee.name}</span>
                              </>
                            ) : (
                              <span className="text-sm text-gray-400 bg-gray-100 dark:bg-slate-700 px-2 py-1 rounded-md truncate inline-block">Unassigned</span>
                            )}
                          </button>
                        </td>
                        <td className="p-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
                          <div>
                            {onStatusChange ? (
                              <QuickStatusDropdown
                                currentStatus={task.status}
                                options={allTaskStatusOptions}
                                allowClosingOverride={Boolean(task.workflow_phase_id && picPhaseIds?.has(String(task.workflow_phase_id)))}
                                onSelect={(nextStatus) => onStatusChange(task, nextStatus)}
                              />
                            ) : (
                              <StatusBadge status={task.status} />
                            )}
                          </div>
                        </td>
                        <td className="p-4 overflow-hidden">
                          <div className="inline-grid">
                            <button
                              type="button"
                              disabled={!canQuickEditTask(task)}
                              onClick={(e) => {
                                if (!canQuickEditTask(task)) return;
                                e.stopPropagation();
                                setQuickEditCell((prev) =>
                                  prev && prev.task.id === task.id && prev.field === 'priority'
                                    ? null
                                    : { task, field: 'priority', anchorEl: e.currentTarget }
                                );
                              }}
                              title={canQuickEditTask(task) ? (lang === 'en' ? 'Click to change priority' : 'Bấm để đổi độ ưu tiên') : undefined}
                              className={`task-list-priority whitespace-nowrap inline-block ${canQuickEditTask(task) ? 'cursor-pointer hover:ring-2 hover:ring-primary/25 transition-all' : 'cursor-default'}`}
                              data-priority={mapPriority(task.priority)==='Urgent'?'high':mapPriority(task.priority).toLowerCase()}
                            >
                              {mapPriority(task.priority)}
                            </button>
                          </div>
                        </td>
                        <td className="p-4 text-sm text-gray-600 dark:text-gray-400 overflow-hidden">
                          <button
                            type="button"
                            disabled={!canQuickEditTask(task)}
                            onClick={(e) => {
                              if (!canQuickEditTask(task)) return;
                              e.stopPropagation();
                              setQuickEditCell((prev) =>
                                prev && prev.task.id === task.id && prev.field === 'due'
                                  ? null
                                  : { task, field: 'due', anchorEl: e.currentTarget }
                              );
                            }}
                            title={canQuickEditTask(task) ? (lang === 'en' ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                            className={`truncate inline-block rounded-[5px] px-1.5 -mx-1.5 py-0.5 ${canQuickEditTask(task) ? 'cursor-pointer hover:bg-blue-100/65 dark:hover:bg-sky-400/15 hover:text-primary dark:hover:text-sky-300 transition-colors' : 'cursor-default'}`}
                          >
                            {task.due_date ? displayDate(task.due_date) : 'N/A'}
                          </button>
                        </td>
                        <td className="p-4 text-right overflow-hidden">
                          <button aria-label={`Xem ${task.title}`} className="task-list-row-menu">
                            <MoreHorizontal className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
              </>
              )}
            </div>
          ))}
        </div>
      )}
      {(() => {
        if (!quickEditCell || !onQuickUpdateTask) return null;
        const { task, field } = quickEditCell;
        const closePopover = () => setQuickEditCell(null);
        if (field === 'priority') {
          return (
            <InlinePriorityPopover
              key={`${task.id}-${field}`}
              anchorRef={quickEditAnchorRef}
              value={task.priority || 'medium'}
              onSelect={(nextPriority) => onQuickUpdateTask(task, { priority: nextPriority }, lang === 'en' ? 'Priority updated' : 'Đã cập nhật độ ưu tiên')}
              onClose={closePopover}
            />
          );
        }
        if (field === 'due') {
          return (
            <InlineDatePopover
              key={`${task.id}-${field}`}
              anchorRef={quickEditAnchorRef}
              startDate={task.due_date}
              endDate={task.due_date}
              mode="single"
              align="right"
              onSave={(_s, nextEnd) => onQuickUpdateTask(task, { due_date: nextEnd || null }, lang === 'en' ? 'Due date updated' : 'Đã cập nhật hạn chót')}
              onClose={closePopover}
            />
          );
        }
        if (field === 'assignee') {
          const assignable = workAssignmentPeople(profile, people, (task as any).department_id || task.project?.department_id || task.campaign?.department_id);
          const picOnlyIds = task.assignee_id ? [String(task.assignee_id)] : [];
          const subOnlyIds = Array.from(
            new Set(
              ((((task as any)?.custom_fields?.assignee_ids as (string | number)[]) || []).map(String))
                .filter((id) => id && !picOnlyIds.includes(id))
            )
          );
          return (
            <InlinePeoplePopover
              key={`${task.id}-${field}`}
              anchorRef={quickEditAnchorRef}
              title={t('tasks.col.assignee')}
              multiple
              showPrimarySubRoles
              entityKind={task.campaign_id ? 'campaign' : 'project'}
              people={assignable.map((person: any) => ({
                id: person.id,
                name: person.name,
                avatar_url: person.avatar_url,
                departmentName: person.department?.name || person.departments?.name,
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
                  ...((task as any)?.custom_fields || {}),
                  assignee_ids: primaryId != null ? [primaryId, ...combinedSubs] : combinedSubs,
                };
                return onQuickUpdateTask(
                  task,
                  { assignee_id: primaryId, custom_fields: nextCustomFields },
                  lang === 'en' ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC'
                );
              }}
              onClose={closePopover}
            />
          );
        }
        return null;
      })()}
</div>);
}
