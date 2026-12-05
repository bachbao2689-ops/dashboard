import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Task } from '../../../hooks/useTasks';
import type { StaffReportMember } from '../../../hooks/useReports';
import { taskBucket, taskDay, taskDone } from '../../../lib/taskTracking';
import {
  BarChart2,
  GripVertical,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from '../../common/icons';

export type ReportGroupBy = 'department' | 'assignee' | 'track' | 'status' | 'priority';
export type ReportStatusFilter = 'all' | 'done' | 'doing' | 'todo' | 'late';
export type ReportTagFilter = 'all' | 'urgent' | 'high' | 'medium' | 'low';

export interface ReportGlobalFilterState {
  projectFilter: string;
  assigneeFilter: string;
  statusFilter: ReportStatusFilter;
  tagFilter: ReportTagFilter;
  groupBy: ReportGroupBy;
}

const CHART_PALETTE = ['#002e6d', '#38bdf8', '#10b981', '#f59e0b', '#8b5cf6', '#f43f5e', '#14b8a6'];

function isTaskOverdue(task: Task, todayIso: string): boolean {
  if (taskDone(task)) return false;
  const due = task.due_date ? String(task.due_date).slice(0, 10) : '';
  return Boolean(due && due < todayIso);
}

function getTaskTrackKey(task: Task): { key: string; label: string } {
  if (task.project?.id || task.project_id) {
    return {
      key: `project:${task.project?.id || task.project_id}`,
      label: task.project?.name || 'Project',
    };
  }
  if (task.campaign?.id || task.campaign_id) {
    return {
      key: `campaign:${task.campaign?.id || task.campaign_id}`,
      label: task.campaign?.name || 'Campaign',
    };
  }
  return { key: 'standalone', label: 'Task lẻ' };
}

export function applyReportGlobalFilters(
  tasks: Task[],
  filters: ReportGlobalFilterState,
  todayIso: string
): Task[] {
  return tasks.filter((t) => {
    if (filters.projectFilter !== 'all') {
      if (getTaskTrackKey(t).key !== filters.projectFilter) return false;
    }
    if (filters.assigneeFilter !== 'all') {
      if (String(t.assignee_id || '') !== String(filters.assigneeFilter)) return false;
    }
    if (filters.statusFilter !== 'all') {
      const done = taskDone(t);
      const late = isTaskOverdue(t, todayIso);
      const bucket = taskBucket(t, todayIso);
      if (filters.statusFilter === 'done' && !done) return false;
      if (filters.statusFilter === 'late' && !late) return false;
      if (filters.statusFilter === 'doing' && (done || (bucket !== 'in_progress' && bucket !== 'in_review'))) return false;
      if (filters.statusFilter === 'todo' && (done || bucket !== 'todo')) return false;
    }
    if (filters.tagFilter !== 'all') {
      const p = String(t.priority || 'medium').toLowerCase();
      if (p !== filters.tagFilter) return false;
    }
    return true;
  });
}

function groupReportTasks(
  tasks: Task[],
  groupBy: ReportGroupBy,
  departments: Array<{ id: string; name: string }>,
  staffMembers: StaffReportMember[],
  todayIso: string,
  isEn: boolean
) {
  const deptMap = new Map<string, string>();
  departments.forEach((d) => deptMap.set(String(d.id), d.name));
  const staffMap = new Map<string, string>();
  staffMembers.forEach((s) => staffMap.set(String(s.id), s.name));

  const buckets = new Map<
    string,
    { name: string; total: number; done: number; doing: number; late: number; completionPct: number }
  >();

  tasks.forEach((t) => {
    let key = 'other';
    let label = isEn ? 'Other' : 'Khác';

    if (groupBy === 'department') {
      const did = t.department_id || t.department?.id || t.project?.department_id || t.campaign?.department_id;
      key = did ? String(did) : 'none';
      label = t.department?.name || (did ? deptMap.get(String(did)) || 'Team' : isEn ? 'Unassigned team' : 'Chưa phân team');
    } else if (groupBy === 'assignee') {
      key = t.assignee_id ? String(t.assignee_id) : 'unassigned';
      label = t.assignee?.name || (t.assignee_id ? staffMap.get(String(t.assignee_id)) || 'Staff' : isEn ? 'Unassigned' : 'Chưa giao');
    } else if (groupBy === 'track') {
      const tr = getTaskTrackKey(t);
      key = tr.key;
      label = tr.label;
    } else if (groupBy === 'status') {
      if (taskDone(t)) {
        key = 'done';
        label = isEn ? 'Done' : 'Hoàn thành';
      } else if (isTaskOverdue(t, todayIso)) {
        key = 'late';
        label = isEn ? 'Overdue' : 'Quá hạn';
      } else if (taskBucket(t, todayIso) === 'in_progress' || taskBucket(t, todayIso) === 'in_review') {
        key = 'doing';
        label = isEn ? 'In Progress' : 'Đang làm';
      } else {
        key = 'todo';
        label = isEn ? 'To Do' : 'Chờ xử lý';
      }
    } else if (groupBy === 'priority') {
      const p = String(t.priority || 'medium').toLowerCase();
      key = p;
      label = p === 'urgent' ? 'Urgent' : p === 'high' ? 'High' : p === 'low' ? 'Low' : 'Medium';
    }

    const row = buckets.get(key) || { name: label, total: 0, done: 0, doing: 0, late: 0, completionPct: 0 };
    row.total += 1;
    if (taskDone(t)) row.done += 1;
    else if (isTaskOverdue(t, todayIso)) row.late += 1;
    else if (taskBucket(t, todayIso) === 'in_progress' || taskBucket(t, todayIso) === 'in_review') row.doing += 1;
    row.completionPct = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
    buckets.set(key, row);
  });

  return Array.from(buckets.values()).sort((a, b) => b.total - a.total);
}

/* ============================================================================
   MODULE 1: ReportGlobalFilterBar
   ============================================================================ */
export const ReportGlobalFilterBar: React.FC<{
  filters: ReportGlobalFilterState;
  onChange: (next: ReportGlobalFilterState) => void;
  tasks: Task[];
  staffMembers: StaffReportMember[];
  departments: Array<{ id: string; name: string }>;
  lang: string;
}> = ({ filters, onChange, tasks, staffMembers, departments, lang }) => {
  const isEn = lang === 'en';
  const [showGroupSummary, setShowGroupSummary] = useState(false);
  const todayIso = useMemo(() => taskDay(new Date().toISOString()), []);

  const trackOptions = useMemo(() => {
    const map = new Map<string, string>();
    tasks.forEach((t) => {
      const tr = getTaskTrackKey(t);
      if (tr.key !== 'standalone') map.set(tr.key, tr.label);
    });
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [tasks]);

  const hasActiveFilter =
    filters.projectFilter !== 'all' ||
    filters.assigneeFilter !== 'all' ||
    filters.statusFilter !== 'all' ||
    filters.tagFilter !== 'all';

  const filteredTasks = useMemo(
    () => applyReportGlobalFilters(tasks, filters, todayIso),
    [tasks, filters, todayIso]
  );

  const groupedSummary = useMemo(
    () => groupReportTasks(filteredTasks, filters.groupBy, departments, staffMembers, todayIso, isEn),
    [filteredTasks, filters.groupBy, departments, staffMembers, todayIso, isEn]
  );

  const selectClass =
    'h-8 px-2.5 rounded-[8px] text-xs font-semibold bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#002e6d] dark:focus:border-sky-400 cursor-pointer';

  return (
    <div className="grid gap-3">
      <div className="card-hub rounded-[12px] p-2.5 border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <select
            aria-label={isEn ? 'Filter by Project / Campaign' : 'Lọc theo Dự án / Chiến dịch'}
            value={filters.projectFilter}
            onChange={(e) => onChange({ ...filters, projectFilter: e.target.value })}
            className={selectClass}
          >
            <option value="all">{isEn ? 'All Projects / Campaigns' : 'Tất cả Dự án / Chiến dịch'}</option>
            {trackOptions.map((tr) => (
              <option key={tr.key} value={tr.key}>
                {tr.label}
              </option>
            ))}
          </select>

          <select
            aria-label={isEn ? 'Filter by Assignee' : 'Lọc theo Nhân sự'}
            value={filters.assigneeFilter}
            onChange={(e) => onChange({ ...filters, assigneeFilter: e.target.value })}
            className={selectClass}
          >
            <option value="all">{isEn ? 'All Assignees' : 'Tất cả Nhân sự'}</option>
            {staffMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label={isEn ? 'Filter by Status' : 'Lọc theo Trạng thái'}
            value={filters.statusFilter}
            onChange={(e) => onChange({ ...filters, statusFilter: e.target.value as ReportStatusFilter })}
            className={selectClass}
          >
            <option value="all">{isEn ? 'All Statuses' : 'Tất cả Trạng thái'}</option>
            <option value="done">{isEn ? 'Done' : 'Hoàn thành'}</option>
            <option value="doing">{isEn ? 'In Progress' : 'Đang làm'}</option>
            <option value="todo">{isEn ? 'To Do' : 'Chờ xử lý'}</option>
            <option value="late">{isEn ? 'Overdue' : 'Quá hạn'}</option>
          </select>

          <select
            aria-label={isEn ? 'Filter by Priority' : 'Lọc theo Mức độ'}
            value={filters.tagFilter}
            onChange={(e) => onChange({ ...filters, tagFilter: e.target.value as ReportTagFilter })}
            className={selectClass}
          >
            <option value="all">{isEn ? 'All Priorities' : 'Tất cả Ưu tiên'}</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label={isEn ? 'Group by' : 'Nhóm theo'}
            value={filters.groupBy}
            onChange={(e) => onChange({ ...filters, groupBy: e.target.value as ReportGroupBy })}
            className={selectClass}
          >
            <option value="department">{isEn ? 'Group: Department' : 'Nhóm: Phòng ban'}</option>
            <option value="assignee">{isEn ? 'Group: Assignee' : 'Nhóm: Nhân sự'}</option>
            <option value="track">{isEn ? 'Group: Project/Campaign' : 'Nhóm: Dự án/Chiến dịch'}</option>
            <option value="status">{isEn ? 'Group: Status' : 'Nhóm: Trạng thái'}</option>
            <option value="priority">{isEn ? 'Group: Priority' : 'Nhóm: Ưu tiên'}</option>
          </select>
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-2 justify-self-start xl:justify-self-end">
          <button
            type="button"
            onClick={() => setShowGroupSummary((prev) => !prev)}
            className={`h-8 px-2.5 rounded-[8px] text-xs font-semibold border transition-colors cursor-pointer ${
              showGroupSummary || hasActiveFilter
                ? 'bg-blue-50 border-blue-300 text-[#002e6d] dark:bg-sky-950/50 dark:border-sky-500/40 dark:text-sky-300'
                : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {isEn ? `Group Summary (${filteredTasks.length})` : `Bảng tổng hợp nhóm (${filteredTasks.length})`}
          </button>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...filters,
                  projectFilter: 'all',
                  assigneeFilter: 'all',
                  statusFilter: 'all',
                  tagFilter: 'all',
                })
              }
              title={isEn ? 'Reset filters' : 'Xóa lọc'}
              className="h-8 px-2.5 rounded-[8px] text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/50 inline-grid grid-flow-col auto-cols-max items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>{isEn ? 'Reset' : 'Xóa lọc'}</span>
            </button>
          )}
        </div>
      </div>

      {(hasActiveFilter || showGroupSummary) && (
        <div className="card-hub rounded-[12px] p-3.5 border border-slate-200/80 dark:border-slate-700/80 overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-bold">{isEn ? 'Group' : 'Nhóm'}</th>
                <th className="py-2 px-3 font-bold text-right">{isEn ? 'Total' : 'Tổng Task'}</th>
                <th className="py-2 px-3 font-bold text-right">{isEn ? 'Done' : 'Hoàn thành'}</th>
                <th className="py-2 px-3 font-bold text-right">{isEn ? 'In Progress' : 'Đang làm'}</th>
                <th className="py-2 px-3 font-bold text-right">{isEn ? 'Overdue' : 'Quá hạn'}</th>
                <th className="py-2 pl-3 font-bold text-right">% {isEn ? 'Completion' : 'Hoàn thành'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {groupedSummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    {isEn ? 'No tasks match current filters.' : 'Không có công việc khớp bộ lọc.'}
                  </td>
                </tr>
              ) : (
                groupedSummary.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-4 font-semibold text-slate-900 dark:text-white">{row.name}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-bold">{row.total}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">{row.done}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-sky-600 dark:text-sky-400 font-semibold">{row.doing}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400 font-semibold">{row.late}</td>
                    <td className="py-2 pl-3 text-right tabular-nums font-bold text-[#002e6d] dark:text-sky-300">
                      {row.completionPct}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   MODULE 2: ReportDateComparisonView (?view=comparison)
   ============================================================================ */
type ComparePreset = 'week' | 'month' | 'quarter';

export const ReportDateComparisonView: React.FC<{
  tasks: Task[];
  staffMembers: StaffReportMember[];
  departments: Array<{ id: string; name: string }>;
  groupBy: ReportGroupBy;
  isDark: boolean;
  lang: string;
}> = ({ tasks, staffMembers, departments, groupBy, isDark, lang }) => {
  const isEn = lang === 'en';
  const [preset, setPreset] = useState<ComparePreset>('week');
  const todayIso = useMemo(() => taskDay(new Date().toISOString()), []);

  const periodRanges = useMemo(() => {
    const now = new Date();
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === 'week') {
      const day = now.getDay() || 7;
      const curStart = new Date(now);
      curStart.setDate(now.getDate() - day + 1);
      const curEnd = new Date(curStart);
      curEnd.setDate(curStart.getDate() + 6);
      const prevStart = new Date(curStart);
      prevStart.setDate(curStart.getDate() - 7);
      const prevEnd = new Date(curStart);
      prevEnd.setDate(curStart.getDate() - 1);
      return { curStart: toIso(curStart), curEnd: toIso(curEnd), prevStart: toIso(prevStart), prevEnd: toIso(prevEnd) };
    }
    if (preset === 'month') {
      const y = now.getFullYear();
      const m = now.getMonth();
      const curStart = new Date(y, m, 1);
      const curEnd = new Date(y, m + 1, 0);
      const prevStart = new Date(y, m - 1, 1);
      const prevEnd = new Date(y, m, 0);
      return { curStart: toIso(curStart), curEnd: toIso(curEnd), prevStart: toIso(prevStart), prevEnd: toIso(prevEnd) };
    }
    const q = Math.floor(now.getMonth() / 3);
    const y = now.getFullYear();
    const curStart = new Date(y, q * 3, 1);
    const curEnd = new Date(y, q * 3 + 3, 0);
    const prevStart = new Date(y, q * 3 - 3, 1);
    const prevEnd = new Date(y, q * 3, 0);
    return { curStart: toIso(curStart), curEnd: toIso(curEnd), prevStart: toIso(prevStart), prevEnd: toIso(prevEnd) };
  }, [preset]);

  const { currentTasks, previousTasks } = useMemo(() => {
    const pickDate = (t: Task) => (t.due_date || t.created_at || '').slice(0, 10);
    const cur: Task[] = [];
    const prev: Task[] = [];
    tasks.forEach((t) => {
      const d = pickDate(t);
      if (!d) return;
      if (d >= periodRanges.curStart && d <= periodRanges.curEnd) cur.push(t);
      else if (d >= periodRanges.prevStart && d <= periodRanges.prevEnd) prev.push(t);
    });
    return { currentTasks: cur, previousTasks: prev };
  }, [tasks, periodRanges]);

  const kpis = useMemo(() => {
    const calc = (arr: Task[]) => {
      const total = arr.length;
      const done = arr.filter(taskDone).length;
      const late = arr.filter((t) => isTaskOverdue(t, todayIso)).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      return { total, done, late, pct };
    };
    const c = calc(currentTasks);
    const p = calc(previousTasks);
    return [
      { label: isEn ? 'Total Tasks' : 'Tổng Task', cur: c.total, prev: p.total, unit: '' },
      { label: isEn ? 'Completed' : 'Hoàn thành', cur: c.done, prev: p.done, unit: '' },
      { label: isEn ? 'Completion Rate' : 'Tỷ lệ hoàn thành', cur: c.pct, prev: p.pct, unit: '%' },
      { label: isEn ? 'Overdue' : 'Quá hạn', cur: c.late, prev: p.late, unit: '', inverse: true },
    ];
  }, [currentTasks, previousTasks, todayIso, isEn]);

  const chartComparison = useMemo(() => {
    const curGroups = groupReportTasks(currentTasks, groupBy, departments, staffMembers, todayIso, isEn);
    const prevGroups = groupReportTasks(previousTasks, groupBy, departments, staffMembers, todayIso, isEn);
    const prevMap = new Map(prevGroups.map((g) => [g.name, g]));
    const names = Array.from(new Set([...curGroups.map((g) => g.name), ...prevGroups.map((g) => g.name)]));

    return names.map((name) => {
      const c = curGroups.find((g) => g.name === name);
      const p = prevMap.get(name);
      return {
        name,
        currentTotal: c?.total || 0,
        previousTotal: p?.total || 0,
        currentDone: c?.done || 0,
        previousDone: p?.done || 0,
      };
    });
  }, [currentTasks, previousTasks, groupBy, departments, staffMembers, todayIso, isEn]);

  return (
    <div className="grid gap-4">
      <div className="card-hub rounded-[12px] p-3.5 border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="grid grid-flow-col auto-cols-max items-center gap-2">
          <TrendingUp size={18} className="text-[#002e6d] dark:text-sky-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {isEn ? 'Period-over-Period Comparison' : 'So sánh hiệu suất theo kỳ'}
          </h2>
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
          {[
            { key: 'week', label: isEn ? 'This Week vs Last Week' : 'Tuần này vs Tuần trước' },
            { key: 'month', label: isEn ? 'This Month vs Last Month' : 'Tháng này vs Tháng trước' },
            { key: 'quarter', label: isEn ? 'This Quarter vs Last Quarter' : 'Quý này vs Quý trước' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPreset(opt.key as ComparePreset)}
              className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold border transition-colors cursor-pointer ${
                preset === opt.key
                  ? 'bg-[#002e6d] text-white border-[#002e6d] dark:bg-sky-600 dark:border-sky-500'
                  : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 KPI Delta Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {kpis.map((kpi) => {
          const delta = kpi.cur - kpi.prev;
          const pctDelta = kpi.prev > 0 ? Math.round((delta / kpi.prev) * 100) : kpi.cur > 0 ? 100 : 0;
          const good = kpi.inverse ? delta <= 0 : delta >= 0;
          return (
            <div key={kpi.label} className="card-hub rounded-[12px] p-4 border border-slate-200/80 dark:border-slate-700/80 grid gap-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{kpi.label}</span>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
                <strong className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {kpi.cur}
                  {kpi.unit}
                </strong>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    good
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                  }`}
                >
                  {delta >= 0 ? `+${pctDelta}%` : `${pctDelta}%`}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                {isEn ? 'Previous period:' : 'Kỳ trước:'} {kpi.prev}
                {kpi.unit}
              </span>
            </div>
          );
        })}
      </div>

      {/* Double BarChart Comparison */}
      <div className="card-hub rounded-[12px] p-4 border border-slate-200/80 dark:border-slate-700/80 grid gap-3">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {isEn ? 'Comparison by Group' : 'Biểu đồ đối chiếu theo nhóm'}
        </h3>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartComparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} />
              <Tooltip />
              <Bar dataKey="previousTotal" name={isEn ? 'Previous' : 'Kỳ trước'} fill={isDark ? '#475569' : '#cbd5e1'} radius={[4, 4, 0, 0]} />
              <Bar dataKey="currentTotal" name={isEn ? 'Current' : 'Kỳ này'} fill={isDark ? '#38bdf8' : '#002e6d'} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   MODULE 3: ReportWidgetBuilderView (?view=builder)
   ============================================================================ */
type WidgetChartType = 'bar' | 'line' | 'pie' | 'burndown' | 'table';
type WidgetAxisX = ReportGroupBy | 'date';
type WidgetAxisY = 'total' | 'done' | 'doing' | 'late' | 'completionPct';

interface CustomReportWidget {
  id: string;
  title: string;
  chartType: WidgetChartType;
  xAxis: WidgetAxisX;
  yAxis: WidgetAxisY;
}

const DEFAULT_CUSTOM_WIDGETS: CustomReportWidget[] = [
  { id: 'w-staff-bar', title: 'Khối lượng công việc theo Nhân sự', chartType: 'bar', xAxis: 'assignee', yAxis: 'total' },
  { id: 'w-status-pie', title: 'Phân bổ Trạng thái công việc', chartType: 'pie', xAxis: 'status', yAxis: 'total' },
  { id: 'w-burndown', title: 'Burn-down tiến độ hoàn thành', chartType: 'burndown', xAxis: 'date', yAxis: 'done' },
];

const WIDGET_STORAGE_KEY = 'kcoffee.reports.custom_widgets_v1';

export const ReportWidgetBuilderView: React.FC<{
  tasks: Task[];
  staffMembers: StaffReportMember[];
  departments: Array<{ id: string; name: string }>;
  isDark: boolean;
  lang: string;
}> = ({ tasks, staffMembers, departments, isDark, lang }) => {
  const isEn = lang === 'en';
  const todayIso = useMemo(() => taskDay(new Date().toISOString()), []);

  const [widgets, setWidgets] = useState<CustomReportWidget[]>(() => {
    try {
      const saved = localStorage.getItem(WIDGET_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_CUSTOM_WIDGETS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(WIDGET_STORAGE_KEY, JSON.stringify(widgets));
    } catch {
      // ignore
    }
  }, [widgets]);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [chartType, setChartType] = useState<WidgetChartType>('bar');
  const [xAxis, setXAxis] = useState<WidgetAxisX>('department');
  const [yAxis, setYAxis] = useState<WidgetAxisY>('total');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const handleCreateWidget = (e: React.FormEvent) => {
    e.preventDefault();
    const next: CustomReportWidget = {
      id: `w-${Date.now()}`,
      title: title.trim() || (isEn ? 'Custom Chart' : 'Biểu đồ tùy chỉnh'),
      chartType,
      xAxis,
      yAxis,
    };
    setWidgets((prev) => [next, ...prev]);
    setTitle('');
    setShowForm(false);
  };

  const getWidgetData = (w: CustomReportWidget) => {
    if (w.xAxis === 'date' || w.chartType === 'burndown') {
      const dayMap = new Map<string, { name: string; total: number; done: number; doing: number; late: number; completionPct: number }>();
      tasks.forEach((t) => {
        const d = (t.due_date || t.created_at || '').slice(0, 10);
        if (!d) return;
        const row = dayMap.get(d) || { name: d.slice(5), total: 0, done: 0, doing: 0, late: 0, completionPct: 0 };
        row.total += 1;
        if (taskDone(t)) row.done += 1;
        else if (isTaskOverdue(t, todayIso)) row.late += 1;
        else row.doing += 1;
        row.completionPct = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
        dayMap.set(d, row);
      });
      return Array.from(dayMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-14)
        .map(([, v]) => v);
    }
    return groupReportTasks(tasks, w.xAxis, departments, staffMembers, todayIso, isEn).slice(0, 10);
  };

  const handleDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    setWidgets((prev) => {
      const fromIdx = prev.findIndex((w) => w.id === draggedId);
      const toIdx = prev.findIndex((w) => w.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setDraggedId(null);
  };

  return (
    <div className="grid gap-4">
      <div className="card-hub rounded-[12px] p-3.5 border border-slate-200/80 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="grid grid-flow-col auto-cols-max items-center gap-2">
          <SlidersHorizontal size={18} className="text-[#002e6d] dark:text-sky-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {isEn ? 'Custom Chart & Widget Builder' : 'Trình tạo Biểu đồ & Widget tùy chỉnh'}
          </h2>
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-2">
          <button
            type="button"
            onClick={() => setWidgets(DEFAULT_CUSTOM_WIDGETS)}
            className="h-8 px-2.5 rounded-[8px] text-xs font-semibold bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 inline-grid grid-flow-col auto-cols-max items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>{isEn ? 'Reset defaults' : 'Mặc định'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="h-8 px-3 rounded-[8px] text-xs font-bold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white inline-grid grid-flow-col auto-cols-max items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} />
            <span>{isEn ? 'New chart' : 'Tạo biểu đồ mới'}</span>
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreateWidget}
          className="card-hub rounded-[12px] p-4 border border-blue-200/80 dark:border-sky-500/30 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <label className="grid gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>{isEn ? 'Widget Title' : 'Tiêu đề biểu đồ'}</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isEn ? 'e.g. Tasks by Team' : 'VD: Tiến độ theo phòng ban'}
              className="h-9 px-2.5 rounded-[8px] text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700"
            />
          </label>

          <label className="grid gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>{isEn ? 'Chart Type' : 'Loại biểu đồ'}</span>
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value as WidgetChartType)}
              className="h-9 px-2.5 rounded-[8px] text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700"
            >
              <option value="bar">Bar Chart</option>
              <option value="line">Line Chart</option>
              <option value="pie">Pie Chart</option>
              <option value="burndown">Burn-down</option>
              <option value="table">Table</option>
            </select>
          </label>

          <label className="grid gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>{isEn ? 'X Axis' : 'Trục X'}</span>
            <select
              value={xAxis}
              onChange={(e) => setXAxis(e.target.value as WidgetAxisX)}
              className="h-9 px-2.5 rounded-[8px] text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700"
            >
              <option value="department">{isEn ? 'Department' : 'Phòng ban'}</option>
              <option value="assignee">{isEn ? 'Assignee' : 'Nhân sự'}</option>
              <option value="status">{isEn ? 'Status' : 'Trạng thái'}</option>
              <option value="track">{isEn ? 'Project / Campaign' : 'Dự án / Chiến dịch'}</option>
              <option value="priority">{isEn ? 'Priority' : 'Ưu tiên'}</option>
              <option value="date">{isEn ? 'Date' : 'Thời gian'}</option>
            </select>
          </label>

          <label className="grid gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>{isEn ? 'Y Axis' : 'Trục Y'}</span>
            <select
              value={yAxis}
              onChange={(e) => setYAxis(e.target.value as WidgetAxisY)}
              className="h-9 px-2.5 rounded-[8px] text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-700"
            >
              <option value="total">{isEn ? 'Total Tasks' : 'Tổng Task'}</option>
              <option value="done">{isEn ? 'Completed' : 'Hoàn thành'}</option>
              <option value="doing">{isEn ? 'In Progress' : 'Đang làm'}</option>
              <option value="late">{isEn ? 'Overdue' : 'Quá hạn'}</option>
              <option value="completionPct">{isEn ? 'Completion %' : '% Hoàn thành'}</option>
            </select>
          </label>

          <button
            type="submit"
            className="h-9 px-4 rounded-[8px] text-xs font-bold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 text-white cursor-pointer"
          >
            {isEn ? 'Add Widget' : 'Thêm Widget'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {widgets.map((w) => {
          const data = getWidgetData(w);
          return (
            <div
              key={w.id}
              draggable
              onDragStart={() => setDraggedId(w.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(w.id)}
              className="card-hub rounded-[14px] p-4 border border-slate-200/80 dark:border-slate-700/80 grid gap-3"
            >
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <GripVertical size={15} className="text-slate-400 cursor-grab" />
                <div className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
                  <BarChart2 size={15} className="text-[#002e6d] dark:text-sky-400 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">{w.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setWidgets((prev) => prev.filter((item) => item.id !== w.id))}
                  aria-label={isEn ? 'Remove widget' : 'Xóa biểu đồ'}
                  className="p-1 rounded-[6px] text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              {w.chartType === 'table' ? (
                <div className="overflow-x-auto max-h-[260px]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                        <th className="py-1.5 pr-3">{w.xAxis}</th>
                        <th className="py-1.5 px-2 text-right">{w.yAxis}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.map((row) => (
                        <tr key={row.name}>
                          <td className="py-1.5 pr-3 font-medium text-slate-800 dark:text-slate-200">{row.name}</td>
                          <td className="py-1.5 px-2 text-right font-bold tabular-nums">{row[w.yAxis]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {w.chartType === 'bar' ? (
                      <BarChart data={data}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <Tooltip />
                        <Bar dataKey={w.yAxis} fill={isDark ? '#38bdf8' : '#002e6d'} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    ) : w.chartType === 'line' ? (
                      <LineChart data={data}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <Tooltip />
                        <Line type="monotone" dataKey={w.yAxis} stroke={isDark ? '#38bdf8' : '#002e6d'} strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    ) : w.chartType === 'burndown' ? (
                      <AreaChart data={data}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} />
                        <Tooltip />
                        <Area type="monotone" dataKey={w.yAxis} stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                      </AreaChart>
                    ) : (
                      <PieChart>
                        <Tooltip />
                        <Pie data={data} dataKey={w.yAxis} nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                          {data.map((_, idx) => (
                            <Cell key={idx} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                          ))}
                        </Pie>
                      </PieChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
