import { useState, useMemo, useEffect, useRef } from 'react';
import type { WorkflowModel } from '../../../hooks/useWorkflowManagement';
import { X, Info, Check, ClipboardList, CheckCircle2, Clock } from '../../common/icons';
import { Avatar } from '../../common/Avatar';
import { FilterPopover } from '../../common/filters/FilterPopover';
import { displayDate, daysUntil, isDone, computeWorkflowCardTimeline } from '../../../lib/workflowHub';
import { isTaskActive, isTaskDone } from '../../../lib/taskStatus';

const handleMagneticMove = (e: React.MouseEvent<HTMLElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
};

export function WorkflowKpis({ model }: { model: WorkflowModel }) {
  const {
    isEn,
    hub,
    currentEntity,
    allTasks,
    kpiTasks,
    kpiScopeRole,
    phases,
    toWorkflowStage,
    canApproveReviewTask,
    handleQuickApproveTask,
  } = model;

  const [activeBoxPopup, setActiveBoxPopup] = useState<number | null>(null);
  const [activeInfoBox, setActiveInfoBox] = useState<number | null>(null);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'done' | 'remaining'>('remaining');
  const [approvingTaskId, setApprovingTaskId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const box1AnchorRef = useRef<HTMLDivElement>(null);
  const box1PanelRef = useRef<HTMLDivElement>(null);
  const box2AnchorRef = useRef<HTMLDivElement>(null);
  const box2PanelRef = useRef<HTMLDivElement>(null);
  const box3AnchorRef = useRef<HTMLDivElement>(null);
  const box3PanelRef = useRef<HTMLDivElement>(null);
  const box4AnchorRef = useRef<HTMLDivElement>(null);
  const box4PanelRef = useRef<HTMLDivElement>(null);

  // Close popups when clicking outside both trigger box & portaled FilterPopover, or pressing Escape
  useEffect(() => {
    if (activeBoxPopup == null && activeInfoBox == null) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !target?.closest('[data-workflow-popover="true"]') &&
        !target?.closest('[data-filter-popover="true"]')
      ) {
        setActiveBoxPopup(null);
        setActiveInfoBox(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveBoxPopup(null);
        setActiveInfoBox(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeBoxPopup, activeInfoBox]);

  const peopleById = useMemo(() => {
    const map = new Map<string, { name: string; avatar_url?: string }>();
    for (const p of hub?.people || []) {
      map.set(String(p.id), { name: p.name, avatar_url: p.avatar_url });
    }
    return map;
  }, [hub?.people]);

  const phasesById = useMemo(() => {
    const map = new Map<string, { position: number; title: string }>();
    for (const p of phases) {
      map.set(String(p.id), { position: p.position, title: p.title || p.name || '' });
    }
    return map;
  }, [phases]);

  const scopedTasks = useMemo(() => (kpiTasks ?? allTasks).filter(isTaskActive), [kpiTasks, allTasks]);

  const scopeNotice = useMemo(() => {
    if (kpiScopeRole === 'full') {
      return isEn ? 'Scope: All tasks in this workflow.' : 'Phạm vi: Toàn bộ công việc trong lộ trình.';
    }
    if (kpiScopeRole === 'leader') {
      return isEn ? 'Scope: Your department team & assigned tasks.' : 'Phạm vi: Công việc của team bạn & phần việc phụ trách.';
    }
    if (kpiScopeRole === 'phase_pic') {
      return isEn ? 'Scope: Phases you lead (PIC) & tasks assigned to you.' : 'Phạm vi: Phase bạn làm PIC & việc được giao cho bạn.';
    }
    return isEn ? 'Scope: Only tasks assigned to you.' : 'Phạm vi: Chỉ theo dõi công việc được giao cho bạn.';
  }, [kpiScopeRole, isEn]);

  // 1. Box 1: Quá hạn (Overdue) - Đỏ (tasks chưa xong có daysUntil(due_date) < 0)
  const overdueTasks = useMemo(() => {
    return scopedTasks.filter((t) => {
      if (isDone(t.status) || isTaskDone(t) || !isTaskActive(t)) return false;
      const d = daysUntil(t.due_date);
      return d != null && d < 0;
    });
  }, [scopedTasks]);

  const overdueReviewSubCount = useMemo(() => {
    return overdueTasks.filter((t) => {
      const stage = toWorkflowStage(t);
      return stage === 'in_qa' || t.status === 'in_review' || t.status === 'in_qa';
    }).length;
  }, [overdueTasks, toWorkflowStage]);
  const overdueOpenSubCount = Math.max(0, overdueTasks.length - overdueReviewSubCount);

  // 2. Box 2: Đến hạn hôm nay (Due Today) - Cam
  const dueTodayTasks = useMemo(() => {
    return scopedTasks.filter((t) => daysUntil(t.due_date) === 0);
  }, [scopedTasks]);

  const todayDoneCount = dueTodayTasks.filter((t) => isDone(t.status) || isTaskDone(t)).length;
  const todayActiveCount = dueTodayTasks.filter(
    (t) => !isDone(t.status) && !isTaskDone(t) && (toWorkflowStage(t) === 'in_progress' || t.status === 'in_progress')
  ).length;
  const todayPendingCount = Math.max(0, dueTodayTasks.length - todayDoneCount - todayActiveCount);

  // 3. Box 3: Khối lượng còn lại (Remaining Scope) - Tím
  const doneTasks = useMemo(
    () => scopedTasks.filter((t) => isDone(t.status) || isTaskDone(t)),
    [scopedTasks]
  );
  const remainingTasks = useMemo(
    () => scopedTasks.filter((t) => !isDone(t.status) && !isTaskDone(t)),
    [scopedTasks]
  );
  const totalTasksCount = scopedTasks.length;
  const remainingTasksCount = Math.max(0, totalTasksCount - doneTasks.length);
  const remainingWorkPct = totalTasksCount > 0 ? Math.round((remainingTasksCount / totalTasksCount) * 100) : 0;
  const completedWorkPct = totalTasksCount > 0 ? 100 - remainingWorkPct : 0;
  const entityTimelineMeta = currentEntity ? computeWorkflowCardTimeline(currentEntity) : null;
  const remainingTimePct = entityTimelineMeta?.hasDeadline
    ? Math.max(0, Math.min(100, Math.round(100 - entityTimelineMeta.progressFillPct)))
    : null;
  const remainingScopeSubline =
    remainingTimePct != null
      ? isEn
        ? `${remainingWorkPct}% scope · ${remainingTimePct}% time left`
        : `Còn ${remainingWorkPct}% việc · ${remainingTimePct}% quỹ tg`
      : isEn
        ? `${remainingWorkPct}% scope · No due`
        : `Còn ${remainingWorkPct}% việc · Chưa có hạn`;

  const filteredScopeTasks = useMemo(() => {
    if (scopeFilter === 'done') return doneTasks;
    if (scopeFilter === 'remaining') return remainingTasks;
    return scopedTasks;
  }, [scopeFilter, scopedTasks, doneTasks, remainingTasks]);

  // 4. Box 4: Chờ kiểm duyệt (Pending Review) - Xanh ngọc
  const inReviewTasks = useMemo(() => {
    return scopedTasks.filter((t) => {
      if (isDone(t.status) || isTaskDone(t) || !isTaskActive(t)) return false;
      const stage = toWorkflowStage(t);
      return stage === 'in_qa' || t.status === 'in_review' || t.status === 'in_qa';
    });
  }, [scopedTasks, toWorkflowStage]);

  const overdueReviewCount = useMemo(() => {
    return inReviewTasks.filter((t) => {
      const d = daysUntil(t.due_date);
      return d != null && d < 0;
    }).length;
  }, [inReviewTasks]);
  const addedTasksCount = useMemo(() => {
    return scopedTasks.filter((t) => !t.workflow_phase_id).length;
  }, [scopedTasks]);

  const handleQuickApprove = async (taskId: string) => {
    if (approvingTaskId) return;
    setApprovingTaskId(taskId);
    try {
      await handleQuickApproveTask(taskId);
    } finally {
      setApprovingTaskId(null);
    }
  };

  const getTaskBadgeInfo = (t: (typeof allTasks)[number]) => {
    const done = isDone(t.status) || isTaskDone(t);
    if (done) {
      return {
        label: isEn ? 'Done' : 'Đã xong',
        className:
          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      };
    }
    const stage = toWorkflowStage(t);
    if (stage === 'in_qa' || t.status === 'in_review' || t.status === 'in_qa') {
      return {
        label: isEn ? 'Review' : 'Chờ duyệt',
        className: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/30',
      };
    }
    const d = daysUntil(t.due_date);
    if (d != null && d < 0) {
      return {
        label: isEn ? 'Overdue' : 'Quá hạn',
        className: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    }
    if (stage === 'in_progress' || t.status === 'in_progress') {
      return {
        label: isEn ? 'Active' : 'Đang làm',
        className: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
      };
    }
    return {
      label: isEn ? 'Todo' : 'Chờ xử lý',
      className: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/30',
    };
  };

  const renderTaskRow = (
    t: (typeof allTasks)[number],
    options?: { allowApproveAction?: boolean }
  ) => {
    const phase = t.workflow_phase_id ? phasesById.get(String(t.workflow_phase_id)) : undefined;
    const phasePillText = phase
      ? `Phase ${phase.position}`
      : isEn
        ? 'Unphased'
        : 'Ngoài chặng';
    const phaseTooltip = phase ? `Phase ${phase.position}: ${phase.title}` : phasePillText;

    const assigneeObj = typeof t.assignee === 'object' ? t.assignee : null;
    const fallbackPerson = t.assignee_id ? peopleById.get(String(t.assignee_id)) : undefined;
    const picName =
      assigneeObj?.name ||
      fallbackPerson?.name ||
      (typeof t.assignee === 'string' && t.assignee) ||
      (isEn ? 'Unassigned' : 'Chưa gán');
    const picAvatar = assigneeObj?.avatar_url || fallbackPerson?.avatar_url;

    const d = daysUntil(t.due_date);
    const isTaskOverdue = !(isDone(t.status) || isTaskDone(t)) && d != null && d < 0;
    const dueLabel = t.due_date ? displayDate(t.due_date) : isEn ? 'No due' : 'Chưa hạn';
    const badge = getTaskBadgeInfo(t);
    const showApproveBtn = Boolean(options?.allowApproveAction && canApproveReviewTask(t));
    const isApproving = approvingTaskId === t.id;

    return (
      <div
        key={t.id}
        className="px-2.5 py-2 rounded-[8px] bg-white/80 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/70 grid gap-1.5 min-w-0"
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-w-0">
          <span
            className="text-[11.5px] font-semibold text-gray-900 dark:text-white truncate min-w-0"
            title={t.title}
          >
            {t.title}
          </span>
          {showApproveBtn ? (
            <button
              type="button"
              disabled={Boolean(approvingTaskId)}
              onClick={() => void handleQuickApprove(t.id)}
              className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait shrink-0"
            >
              <Check size={10} aria-hidden="true" />
              <span>{isApproving ? (isEn ? 'Saving...' : 'Đang duyệt...') : isEn ? 'Approve' : 'Duyệt'}</span>
            </button>
          ) : (
            <span
              className={`px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-bold border whitespace-nowrap shrink-0 ${badge.className}`}
            >
              {badge.label}
            </span>
          )}
        </div>

        <div className="grid grid-cols-[auto_minmax(0,max-content)_auto] justify-start items-center gap-2 text-[10.5px] min-w-0">
          <span
            className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-bold bg-violet-500/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300 border border-violet-500/25 whitespace-nowrap shrink-0"
            title={phaseTooltip}
          >
            {phasePillText}
          </span>
          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 min-w-0">
            <Avatar name={picName} src={picAvatar} className="w-4 h-4 text-[7px] shrink-0" />
            <span className="truncate text-gray-700 dark:text-slate-300 max-w-[115px]">{picName}</span>
          </span>
          <span
            className={`whitespace-nowrap shrink-0 tabular-nums ${
              isTaskOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-gray-500 dark:text-slate-400'
            }`}
          >
            {dueLabel}
          </span>
        </div>
      </div>
    );
  };

  if (!currentEntity) return null;

  return (
    <div ref={containerRef} className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 w-full relative">
      {/* Box 1: Quá hạn (Overdue) - Đỏ */}
      <div
        ref={box1AnchorRef}
        className={`relative ${activeBoxPopup === 1 || activeInfoBox === 1 ? 'z-[90]' : 'z-10'}`}
        data-workflow-popover="true"
      >
        <div
          role="button"
          tabIndex={0}
          onMouseMove={handleMagneticMove}
          onClick={() => {
            setActiveInfoBox(null);
            setActiveBoxPopup((prev) => (prev === 1 ? null : 1));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveInfoBox(null);
              setActiveBoxPopup((prev) => (prev === 1 ? null : 1));
            }
          }}
          className={`hover-magnetic-card magnetic-rose p-2 sm:p-2.5 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 grid grid-flow-row content-between gap-1 min-w-0 shadow-2xs cursor-pointer transition-all hover:border-rose-400/80 dark:hover:border-rose-500/60 hover:shadow-md hover:-translate-y-0.5 ${
            activeBoxPopup === 1 ? 'ring-2 ring-rose-500 shadow-md' : ''
          }`}
        >
          <div className="grid grid-cols-[1fr_auto] items-center gap-1 w-full min-w-0">
            <span className="text-[10px] sm:text-[10.5px] font-bold text-gray-700 dark:text-slate-300 truncate">
              {isEn ? 'Overdue' : 'Quá hạn'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveBoxPopup(null);
                setActiveInfoBox((prev) => (prev === 1 ? null : 1));
              }}
              className="p-0.5 rounded text-gray-400 hover:text-rose-500 transition-colors cursor-pointer"
              title={isEn ? 'Mechanism info' : 'Giải thích cơ chế'}
            >
              <Info size={11} />
            </button>
          </div>
          <div className="text-base sm:text-lg font-extrabold text-rose-600 dark:text-rose-400 tracking-tight leading-none truncate">
            {overdueTasks.length} {isEn ? 'Overdue' : 'Quá hạn'}
          </div>
          <div
            className="text-[9px] sm:text-[9.5px] text-slate-500 dark:text-slate-400 truncate"
            title={`${overdueReviewSubCount} ${isEn ? 'Review' : 'Chờ duyệt'} · ${overdueOpenSubCount} ${isEn ? 'Open' : 'Đang mở'}`}
          >
            {overdueReviewSubCount} {isEn ? 'Review' : 'Chờ duyệt'} · {overdueOpenSubCount} {isEn ? 'Open' : 'Đang mở'}
          </div>
        </div>

        {activeInfoBox === 1 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="dropdown-liquid-glass absolute left-0 top-[calc(100%+6px)] z-50 w-60 sm:w-64 p-2.5 rounded-[10px] text-left text-[11px] text-gray-700 dark:text-slate-200"
          >
            <div className="font-bold text-rose-600 dark:text-rose-400 mb-1">
              {isEn ? 'Mechanism: Overdue' : 'Cơ chế: Quá hạn'}
            </div>
            <div>
              {isEn
                ? 'Counts unfinished tasks past their due date within your role scope.'
                : 'Đếm các công việc chưa hoàn thành đã quá hạn chót thuộc phạm vi theo dõi của bạn.'}
              <div className="mt-1.5 pt-1.5 border-t border-gray-200/70 dark:border-slate-700/70 text-[10px] font-semibold text-gray-500 dark:text-slate-400">
                {scopeNotice}
              </div>
            </div>
          </div>
        )}

        {activeBoxPopup === 1 && (
          <FilterPopover
            anchorRef={box1AnchorRef}
            panelRef={box1PanelRef}
            align="left"
            onClose={() => setActiveBoxPopup(null)}
            className="w-[min(24.5rem,calc(100vw-24px))] p-2.5 sm:p-3 rounded-[12px] space-y-2 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1.5 border-b border-gray-100 dark:border-slate-800">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">
                {isEn ? 'Overdue Tasks' : 'Công việc quá hạn'} ({overdueTasks.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveBoxPopup(null)}
                aria-label={isEn ? 'Close' : 'Đóng'}
                className="w-6 h-6 rounded-full grid place-items-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
              {overdueTasks.length === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400">
                  {isEn ? 'Great! No overdue tasks in this workflow.' : 'Tuyệt vời! Không có công việc nào bị quá hạn.'}
                </div>
              ) : (
                overdueTasks.map((t) => renderTaskRow(t))
              )}
            </div>
          </FilterPopover>
        )}
      </div>

      {/* Box 2: Đến hạn hôm nay (Due Today) - Cam */}
      <div
        ref={box2AnchorRef}
        className={`relative ${activeBoxPopup === 2 || activeInfoBox === 2 ? 'z-[90]' : 'z-10'}`}
        data-workflow-popover="true"
      >
        <div
          role="button"
          tabIndex={0}
          onMouseMove={handleMagneticMove}
          onClick={() => {
            setActiveInfoBox(null);
            setActiveBoxPopup((prev) => (prev === 2 ? null : 2));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveInfoBox(null);
              setActiveBoxPopup((prev) => (prev === 2 ? null : 2));
            }
          }}
          className={`hover-magnetic-card magnetic-amber p-2 sm:p-2.5 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 grid grid-flow-row content-between gap-1 min-w-0 shadow-2xs cursor-pointer transition-all hover:border-amber-400/80 dark:hover:border-amber-500/60 hover:shadow-md hover:-translate-y-0.5 ${
            activeBoxPopup === 2 ? 'ring-2 ring-amber-500 shadow-md' : ''
          }`}
        >
          <div className="grid grid-cols-[1fr_auto] items-center gap-1 w-full min-w-0">
            <span className="text-[10px] sm:text-[10.5px] font-bold text-gray-700 dark:text-slate-300 truncate">
              {isEn ? 'Due Today' : 'Đến hạn hôm nay'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveBoxPopup(null);
                setActiveInfoBox((prev) => (prev === 2 ? null : 2));
              }}
              className="p-0.5 rounded text-gray-400 hover:text-amber-500 transition-colors cursor-pointer"
              title={isEn ? 'Mechanism info' : 'Giải thích cơ chế'}
            >
              <Info size={11} />
            </button>
          </div>
          <div className="text-base sm:text-lg font-extrabold text-amber-600 dark:text-amber-400 tracking-tight leading-none truncate">
            {dueTodayTasks.length} {isEn ? (dueTodayTasks.length === 1 ? 'Task' : 'Tasks') : 'Công việc'}
          </div>
          <div
            className="text-[9px] sm:text-[9.5px] text-slate-500 dark:text-slate-400 truncate"
            title={`${todayDoneCount} ${isEn ? 'Done' : 'Xong'} · ${todayActiveCount} ${isEn ? 'Active' : 'Đang làm'} · ${todayPendingCount} ${isEn ? 'Due Today' : 'Hạn hôm nay'}`}
          >
            {todayDoneCount} {isEn ? 'Done' : 'Xong'} · {todayActiveCount} {isEn ? 'Active' : 'Đang làm'} · {todayPendingCount} {isEn ? 'Due' : 'Hạn'}
          </div>
        </div>

        {activeInfoBox === 2 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="dropdown-liquid-glass absolute right-0 lg:right-auto lg:left-0 top-[calc(100%+6px)] z-50 w-60 sm:w-64 p-2.5 rounded-[10px] text-left text-[11px] text-gray-700 dark:text-slate-200"
          >
            <div className="font-bold text-amber-600 dark:text-amber-400 mb-1">
              {isEn ? 'Mechanism: Due Today' : 'Cơ chế: Đến hạn hôm nay'}
            </div>
            <div>
              {isEn
                ? 'Aggregates tasks due today within your role scope with assigned PICs and statuses.'
                : 'Tổng hợp các đầu việc có hạn chót trong ngày hôm nay thuộc phạm vi của bạn kèm Phase và trạng thái.'}
              <div className="mt-1.5 pt-1.5 border-t border-gray-200/70 dark:border-slate-700/70 text-[10px] font-semibold text-gray-500 dark:text-slate-400">
                {scopeNotice}
              </div>
            </div>
          </div>
        )}

        {activeBoxPopup === 2 && (
          <FilterPopover
            anchorRef={box2AnchorRef}
            panelRef={box2PanelRef}
            align="left"
            onClose={() => setActiveBoxPopup(null)}
            className="w-[min(24.5rem,calc(100vw-24px))] p-2.5 sm:p-3 rounded-[12px] space-y-2 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1.5 border-b border-gray-100 dark:border-slate-800">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">
                {isEn ? 'Due Today Tasks' : 'Công việc đến hạn hôm nay'} ({dueTodayTasks.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveBoxPopup(null)}
                aria-label={isEn ? 'Close' : 'Đóng'}
                className="w-6 h-6 rounded-full grid place-items-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
              {dueTodayTasks.length === 0 ? (
                <div className="py-5 text-center text-xs text-gray-500 dark:text-slate-400">
                  {isEn ? 'No tasks scheduled for today.' : 'Hôm nay không có task nào đến hạn.'}
                </div>
              ) : (
                dueTodayTasks.map((t) => renderTaskRow(t))
              )}
            </div>
          </FilterPopover>
        )}
      </div>

      {/* Box 3: Khối lượng còn lại (Remaining Scope) - Tím */}
      <div
        ref={box3AnchorRef}
        className={`relative ${activeBoxPopup === 3 || activeInfoBox === 3 ? 'z-[90]' : 'z-10'}`}
        data-workflow-popover="true"
      >
        <div
          role="button"
          tabIndex={0}
          onMouseMove={handleMagneticMove}
          onClick={() => {
            setActiveInfoBox(null);
            setActiveBoxPopup((prev) => (prev === 3 ? null : 3));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveInfoBox(null);
              setActiveBoxPopup((prev) => (prev === 3 ? null : 3));
            }
          }}
          className={`hover-magnetic-card magnetic-violet p-2 sm:p-2.5 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 grid grid-flow-row content-between gap-1 min-w-0 shadow-2xs cursor-pointer transition-all hover:border-violet-400/80 dark:hover:border-violet-500/60 hover:shadow-md hover:-translate-y-0.5 ${
            activeBoxPopup === 3 ? 'ring-2 ring-violet-500 shadow-md' : ''
          }`}
        >
          <div className="grid grid-cols-[1fr_auto] items-center gap-1 w-full min-w-0">
            <span className="text-[10px] sm:text-[10.5px] font-bold text-gray-700 dark:text-slate-300 truncate">
              {isEn ? 'Remaining Scope' : 'Khối lượng còn lại'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveBoxPopup(null);
                setActiveInfoBox((prev) => (prev === 3 ? null : 3));
              }}
              className="p-0.5 rounded text-gray-400 hover:text-violet-500 transition-colors cursor-pointer"
              title={isEn ? 'Mechanism info' : 'Giải thích cơ chế'}
            >
              <Info size={11} />
            </button>
          </div>
          <div className="text-base sm:text-lg font-extrabold text-violet-600 dark:text-violet-400 tracking-tight leading-none truncate">
            {isEn ? `${remainingTasksCount}/${totalTasksCount} Tasks Left` : `Còn ${remainingTasksCount}/${totalTasksCount} việc`}
          </div>
          <div
            className="text-[9px] sm:text-[9.5px] text-slate-500 dark:text-slate-400 truncate"
            title={isEn ? `Total ${totalTasksCount} · Done ${doneTasks.length} · Left ${remainingTasksCount}` : `Tổng ${totalTasksCount} · Xong ${doneTasks.length} · Còn ${remainingTasksCount}`}
          >
            {isEn ? `Total ${totalTasksCount} · Done ${doneTasks.length} · Left ${remainingTasksCount}` : `Tổng ${totalTasksCount} · Xong ${doneTasks.length} · Còn ${remainingTasksCount}`}
          </div>
        </div>

        {activeInfoBox === 3 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="dropdown-liquid-glass absolute left-0 lg:left-auto lg:right-0 top-[calc(100%+6px)] z-50 w-60 sm:w-64 p-2.5 rounded-[10px] text-left text-[11px] text-gray-700 dark:text-slate-200"
          >
            <div className="font-bold text-violet-600 dark:text-violet-400 mb-1">
              {isEn ? 'Mechanism: Remaining Scope' : 'Cơ chế: Khối lượng còn lại'}
            </div>
            <div>
              {isEn
                ? 'Tracks completed vs remaining deliverables within your role scope with instant filter buttons.'
                : 'Đối chiếu khối lượng công việc đã xong và còn lại thuộc phạm vi của bạn, bấm vào ô KPI để lọc nhanh.'}
              <div className="mt-1.5 pt-1.5 border-t border-gray-200/70 dark:border-slate-700/70 text-[10px] font-semibold text-gray-500 dark:text-slate-400">
                {scopeNotice}
              </div>
            </div>
          </div>
        )}

        {activeBoxPopup === 3 && (
          <FilterPopover
            anchorRef={box3AnchorRef}
            panelRef={box3PanelRef}
            align="right"
            onClose={() => setActiveBoxPopup(null)}
            className="w-[min(24.5rem,calc(100vw-24px))] p-2.5 sm:p-3 rounded-[12px] space-y-2 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1.5 border-b border-gray-100 dark:border-slate-800">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">
                {isEn ? 'Remaining Scope' : 'Khối lượng còn lại'}
              </span>
              <button
                type="button"
                onClick={() => setActiveBoxPopup(null)}
                aria-label={isEn ? 'Close' : 'Đóng'}
                className="w-6 h-6 rounded-full grid place-items-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[10px] bg-slate-100/75 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70">
              <button
                type="button"
                aria-pressed={scopeFilter === 'all'}
                onClick={() => setScopeFilter('all')}
                className={`grid grid-flow-col auto-cols-max items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 sm:px-1.5 rounded-[7px] border whitespace-nowrap transition-all cursor-pointer ${
                  scopeFilter === 'all'
                    ? 'bg-white/95 dark:bg-slate-800 border-slate-400/70 dark:border-slate-500 ring-1 ring-slate-400/40 shadow-2xs text-slate-800 dark:text-slate-100'
                    : 'bg-transparent border-transparent text-gray-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <ClipboardList size={11} className="text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="text-[10.5px] font-semibold leading-none whitespace-nowrap">
                  {isEn ? 'Total' : 'Tổng task'}
                </span>
                <span className="px-1 sm:px-1.5 py-px rounded-[5px] text-[10.5px] font-extrabold leading-tight tabular-nums bg-slate-500/12 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200">
                  {totalTasksCount}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={scopeFilter === 'done'}
                onClick={() => setScopeFilter('done')}
                className={`grid grid-flow-col auto-cols-max items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 sm:px-1.5 rounded-[7px] border whitespace-nowrap transition-all cursor-pointer ${
                  scopeFilter === 'done'
                    ? 'bg-white/95 dark:bg-slate-800 border-emerald-500/50 ring-1 ring-emerald-500/40 shadow-2xs text-emerald-700 dark:text-emerald-300'
                    : 'bg-transparent border-transparent text-gray-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <CheckCircle2 size={11} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-[10.5px] font-semibold leading-none whitespace-nowrap">
                  {isEn ? 'Done' : 'Đã xong'}
                </span>
                <span className="px-1 sm:px-1.5 py-px rounded-[5px] text-[10.5px] font-extrabold leading-tight tabular-nums bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  {doneTasks.length}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={scopeFilter === 'remaining'}
                onClick={() => setScopeFilter('remaining')}
                className={`grid grid-flow-col auto-cols-max items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 sm:px-1.5 rounded-[7px] border whitespace-nowrap transition-all cursor-pointer ${
                  scopeFilter === 'remaining'
                    ? 'bg-white/95 dark:bg-slate-800 border-violet-500/50 ring-1 ring-violet-500/40 shadow-2xs text-violet-700 dark:text-violet-300'
                    : 'bg-transparent border-transparent text-gray-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <Clock size={11} className="text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span className="text-[10.5px] font-semibold leading-none whitespace-nowrap">
                  {isEn ? 'Left' : 'Còn lại'}
                </span>
                <span className="px-1 sm:px-1.5 py-px rounded-[5px] text-[10.5px] font-extrabold leading-tight tabular-nums bg-violet-500/15 text-violet-700 dark:text-violet-300">
                  {remainingTasksCount}
                </span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="w-full bg-slate-200/90 dark:bg-slate-700/80 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-violet-600 dark:bg-violet-400 h-full rounded-full transition-all duration-300"
                  style={{ width: `${completedWorkPct}%` }}
                />
              </div>
              <div className="text-[10.5px] text-slate-600 dark:text-slate-300 text-center font-medium">
                {isEn
                  ? `Completed ${completedWorkPct}% · ${remainingScopeSubline}`
                  : `Hoàn thành ${completedWorkPct}% · ${remainingScopeSubline}`}
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
              {filteredScopeTasks.length === 0 ? (
                <div className="py-4 text-center text-xs text-gray-500 dark:text-slate-400">
                  {isEn ? 'No tasks in this filter.' : 'Không có công việc trong mục này.'}
                </div>
              ) : (
                filteredScopeTasks.map((t) => renderTaskRow(t))
              )}
            </div>
          </FilterPopover>
        )}
      </div>

      {/* Box 4: Chờ kiểm duyệt (Pending Review) - Xanh ngọc */}
      <div
        ref={box4AnchorRef}
        className={`relative ${activeBoxPopup === 4 || activeInfoBox === 4 ? 'z-[90]' : 'z-10'}`}
        data-workflow-popover="true"
      >
        <div
          role="button"
          tabIndex={0}
          onMouseMove={handleMagneticMove}
          onClick={() => {
            setActiveInfoBox(null);
            setActiveBoxPopup((prev) => (prev === 4 ? null : 4));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveInfoBox(null);
              setActiveBoxPopup((prev) => (prev === 4 ? null : 4));
            }
          }}
          className={`hover-magnetic-card [--glow-color:20,184,166] p-2 sm:p-2.5 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 grid grid-flow-row content-between gap-1 min-w-0 shadow-2xs cursor-pointer transition-all hover:border-teal-400/80 dark:hover:border-teal-500/60 hover:shadow-md hover:-translate-y-0.5 ${
            activeBoxPopup === 4 ? 'ring-2 ring-teal-500 shadow-md' : ''
          }`}
        >
          <div className="grid grid-cols-[1fr_auto] items-center gap-1 w-full min-w-0">
            <span className="text-[10px] sm:text-[10.5px] font-bold text-gray-700 dark:text-slate-300 truncate">
              {isEn ? 'Pending Review' : 'Chờ kiểm duyệt'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveBoxPopup(null);
                setActiveInfoBox((prev) => (prev === 4 ? null : 4));
              }}
              className="p-0.5 rounded text-gray-400 hover:text-teal-500 transition-colors cursor-pointer"
              title={isEn ? 'Mechanism info' : 'Giải thích cơ chế'}
            >
              <Info size={11} />
            </button>
          </div>
          <div className="text-base sm:text-lg font-extrabold text-teal-600 dark:text-teal-400 tracking-tight leading-none truncate">
            {inReviewTasks.length} {isEn ? 'In Review' : 'Chờ duyệt'}
          </div>
          <div
            className="text-[9px] sm:text-[9.5px] text-slate-500 dark:text-slate-400 truncate"
            title={`${overdueReviewCount} ${isEn ? 'Overdue' : 'Quá hạn duyệt'} · +${addedTasksCount} ${isEn ? 'Ad-hoc' : 'Việc phát sinh'}`}
          >
            {overdueReviewCount} {isEn ? 'Late' : 'Quá hạn'} · +{addedTasksCount} {isEn ? 'Added' : 'Phát sinh'}
          </div>
        </div>

        {activeInfoBox === 4 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="dropdown-liquid-glass absolute right-0 top-[calc(100%+6px)] z-50 w-60 sm:w-64 p-2.5 rounded-[10px] text-left text-[11px] text-gray-700 dark:text-slate-200"
          >
            <div className="font-bold text-teal-600 dark:text-teal-400 mb-1">
              {isEn ? 'Mechanism: Pending Review' : 'Cơ chế: Chờ kiểm duyệt'}
            </div>
            <div>
              {isEn
                ? 'Queue of tasks awaiting review within your role scope; Admin, Manager, Leader, or Phase PIC can approve directly.'
                : 'Danh sách công việc chờ duyệt thuộc phạm vi của bạn; Admin, Manager, Leader hoặc PIC Phase có thể bấm Duyệt nhanh.'}
              <div className="mt-1.5 pt-1.5 border-t border-gray-200/70 dark:border-slate-700/70 text-[10px] font-semibold text-gray-500 dark:text-slate-400">
                {scopeNotice}
              </div>
            </div>
          </div>
        )}

        {activeBoxPopup === 4 && (
          <FilterPopover
            anchorRef={box4AnchorRef}
            panelRef={box4PanelRef}
            align="right"
            onClose={() => setActiveBoxPopup(null)}
            className="w-[min(24.5rem,calc(100vw-24px))] p-2.5 sm:p-3 rounded-[12px] space-y-2 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1.5 border-b border-gray-100 dark:border-slate-800">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">
                {isEn ? 'Pending Review' : 'Chờ kiểm duyệt'} ({inReviewTasks.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveBoxPopup(null)}
                aria-label={isEn ? 'Close' : 'Đóng'}
                className="w-6 h-6 rounded-full grid place-items-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
              {inReviewTasks.length === 0 ? (
                <div className="py-5 text-center text-xs text-emerald-600 dark:text-emerald-400">
                  {isEn ? 'No tasks waiting in review queue.' : 'Không có công việc nào đang chờ duyệt.'}
                </div>
              ) : (
                inReviewTasks.map((t) => renderTaskRow(t, { allowApproveAction: true }))
              )}
            </div>
          </FilterPopover>
        )}
      </div>
    </div>
  );
}
