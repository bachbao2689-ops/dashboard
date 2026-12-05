import { taskDone, taskOpen } from '../lib/taskTracking';
import toast from 'react-hot-toast';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts';
import { Calendar, Bot, Download, CheckCircle, Clock, AlertCircle, XCircle, ChevronRight, Plus } from '../components/common/icons';
import { useTranslation } from '../i18n/translations';
import { useDashboard } from '../hooks/useDashboard';
import { useUiStore } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { useRememberedState } from '../hooks/useRememberedState';
import { isAdmin } from '../lib/roleScope';
import { transitionBorrowRequest } from '../services/borrowWorkflow';
import type { BorrowAction } from '../services/borrowWorkflow';
import { displayDate } from '../lib/workflowHub';

type BadgeStatus = 'success' | 'info' | 'warning' | 'danger';
type PeriodKey = 'week' | 'month' | 'quarter' | 'year';
type KpiKey = 'my-tasks' | 'due-soon' | 'borrowed' | 'overdue';

const INK = 'text-slate-900 dark:text-white';
const MUTED = 'text-slate-500 dark:text-slate-400';
const LINK = 'text-[#002e6d] dark:text-sky-400';
const PANEL = 'card-hub';
const INNER = 'border border-slate-200/80 dark:border-slate-700/60';
const LABEL = 'text-xs font-bold tracking-[0.12em] uppercase text-slate-500 dark:text-slate-400';

const PERIODS: Array<{ id: PeriodKey; labelVi: string; labelEn: string }> = [
  { id: 'week', labelVi: 'Tuần này', labelEn: 'This week' },
  { id: 'month', labelVi: 'Tháng này', labelEn: 'This month' },
  { id: 'quarter', labelVi: 'Quý IV', labelEn: 'Q4' },
  { id: 'year', labelVi: 'Cả năm', labelEn: 'Full year' },
];

const StatusBadge: React.FC<{ label: React.ReactNode; status: BadgeStatus }> = ({ label, status }) => (
  <span className="dash-badge" data-status={status}>
    {label}
  </span>
);

export const Overview: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const { data, loading, error, refetch } = useDashboard();
  const theme = useUiStore((state) => state.theme);
  const lang = useUiStore((state) => state.lang);
  const isEn = lang === 'en';
  const isDark = theme === 'dark' || (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const user = useAuthStore((state) => state.user);
  const canAdmin = isAdmin(profile);
  const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'Admin';

  const [dateRange, setDateRange] = useRememberedState('overview.dateRange', '');
  const [period, setPeriod] = useRememberedState<PeriodKey>('overview.period', 'month');
  const [selectedKpi, setSelectedKpi] = useState<KpiKey>('my-tasks');

  useEffect(() => {
    const el = document.getElementById('overview-date-range');
    const handleChange = (e: Event) => {
      const target = e.target as HTMLInputElement | null;
      setDateRange(target?.value || '');
    };
    el?.addEventListener('change', handleChange);
    return () => el?.removeEventListener('change', handleChange);
  }, [setDateRange]);

  const handleUpdateStatus = async (id: string, action: BorrowAction) => {
    try {
      await transitionBorrowRequest(id, action, profile);
      await refetch();
      toast.success(action === 'approve' ? 'Đã duyệt yêu cầu mượn.' : 'Đã từ chối yêu cầu mượn.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được yêu cầu.');
    }
  };

  const openCal = (e: React.MouseEvent) => {
    const w = window as unknown as { openCalendar?: (opts: { displayId: string; mode: string }, ev: React.MouseEvent) => void };
    if (w.openCalendar) {
      w.openCalendar({ displayId: 'overview-date-range', mode: 'range' }, e);
    }
  };

  const periodFilteredTasks = useMemo(() => {
    const now = new Date();
    const start = new Date(now);
    if (period === 'week') start.setDate(now.getDate() - 7);
    else if (period === 'month') start.setDate(1);
    else if (period === 'quarter') start.setMonth(Math.floor(now.getMonth() / 3) * 3, 1);
    else start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);

    return data.tasks.filter((tk) => {
      const raw = tk.due_date || tk.created_at || tk.start_date;
      if (!raw) return true;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) || d >= start;
    });
  }, [data.tasks, period]);

  const weekData = useMemo(() => {
    const days: { name: string; count: number; today: boolean }[] = [];
    const now = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const real = periodFilteredTasks.filter(
        (tk) => taskOpen(tk) && tk.due_date && new Date(tk.due_date).toDateString() === d.toDateString(),
      ).length;
      days.push({ name: d.toLocaleDateString('en-US', { weekday: 'short' }), count: real, today: i === 0 });
    }
    return days;
  }, [periodFilteredTasks]);

  const taskStatusData = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 4 }, (_, index) => {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((3 - index) * 7 + 6));
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (3 - index) * 7);
      const inWeek = (task: { created_at?: string | null; start_date?: string | null }) => {
        const dt = new Date(task.created_at || task.start_date || 0);
        return dt >= start && dt <= end;
      };
      return {
        name: `W${index + 1}`,
        created: periodFilteredTasks.filter(inWeek).length,
        done: periodFilteredTasks.filter(
          (task) => taskDone(task) && task.completed_at && new Date(task.completed_at) >= start && new Date(task.completed_at) <= end,
        ).length,
      };
    });
  }, [periodFilteredTasks]);

  const created = periodFilteredTasks.length;
  const done = periodFilteredTasks.filter((task) => taskDone(task)).length;
  const donePct = created ? Math.round((done / created) * 100) : 0;
  const pendingApprovals = data.recentRequests.filter((r) => r.approval_status === 'pending').length;
  const assetUtilization = data.assetStatusData;

  const kpis: Array<{
    id: KpiKey;
    label: string;
    value: number;
    detail: string;
    badge: { label: string; status: BadgeStatus };
    route: string;
  }> = [
    {
      id: 'my-tasks',
      label: t('overview.myTasks'),
      value: data.myTasksCount,
      detail: `${donePct}% ${isEn ? 'completed' : 'hoàn thành'} · ${done}/${created}`,
      badge: { label: `${donePct}%`, status: 'success' },
      route: '/tasks?scope=mine',
    },
    {
      id: 'due-soon',
      label: t('overview.dueSoon'),
      value: data.dueSoonCount,
      detail: isEn ? 'Next 7 days schedule' : 'Hạn trong 7 ngày tới',
      badge: { label: isEn ? 'Active' : 'Đang chạy', status: 'info' },
      route: '/tasks?scope=due-soon',
    },
    {
      id: 'borrowed',
      label: t('overview.borrowed'),
      value: data.borrowedCount,
      detail: `${pendingApprovals} ${isEn ? 'pending approval' : 'chờ duyệt'}`,
      badge: { label: isEn ? 'Assets' : 'Thiết bị', status: 'warning' },
      route: '/borrow-requests?scope=mine',
    },
    {
      id: 'overdue',
      label: t('overview.overdue'),
      value: data.overdueCount,
      detail: data.overdueCount > 0 ? t('overview.actionRequired') : isEn ? 'All on track' : 'Đúng tiến độ',
      badge: {
        label: data.overdueCount > 0 ? (isEn ? 'Priority' : 'Ưu tiên') : isEn ? 'Clean' : 'Ổn định',
        status: data.overdueCount > 0 ? 'danger' : 'success',
      },
      route: '/tasks?scope=overdue',
    },
  ];

  const operationalRows = useMemo(() => {
    return data.upcomingTasks.slice(0, 6).map((task, idx) => {
      const status: BadgeStatus =
        task.priority === 'urgent' || task.priority === 'high'
          ? 'danger'
          : task.status === 'in_progress'
            ? 'info'
            : taskDone(task)
              ? 'success'
              : 'warning';
      const statusLabel = taskDone(task)
        ? isEn ? 'Done' : 'Hoàn tất'
        : task.status === 'in_progress'
          ? isEn ? 'In progress' : 'Đang thực hiện'
          : task.priority === 'urgent' || task.priority === 'high'
            ? isEn ? 'Urgent' : 'Ưu tiên cao'
            : isEn ? 'Queued' : 'Chờ xử lý';
      const pct = taskDone(task) ? '100%' : task.status === 'in_progress' ? '65%' : '20%';
      return {
        id: String(task.id).slice(0, 8).toUpperCase() || `TSK-${idx + 1}`,
        rawId: String(task.id),
        title: task.title,
        owner: task.assignee?.name || t('common.unassigned'),
        due: task.due_date ? displayDate(task.due_date) : '—',
        badge: { label: statusLabel, status },
        progress: pct,
      };
    });
  }, [data.upcomingTasks, isEn, t]);

  const exportCsv = () => {
    const header = 'ID,Title,Owner,Due,Status,Progress\n';
    const body = operationalRows
      .map((r) => `"${r.id}","${String(r.title).replace(/"/g, '""')}","${r.owner}","${r.due}","${r.badge.label}","${r.progress}"`)
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kcoffee-overview-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const grid = isDark ? '#334155' : '#e8eef8';
  const axis = isDark ? '#94a3b8' : '#6f84a1';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#002e6d',
    borderRadius: 10,
    border: 'none',
    color: '#fff',
    fontSize: 12,
    padding: '6px 10px',
  };

  if (loading) {
    return <div className={`p-8 text-center ${MUTED}`}>Loading Dashboard...</div>;
  }

  return (
    <div className="metal-overview-page space-y-5 w-full z-10 relative font-sans">
      {error && (
        <div className="bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 px-3 py-2 rounded-[10px] border border-amber-200 dark:border-amber-500/30 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
          <AlertCircle size={16} />
          <span className="text-xs font-semibold">Chưa đồng bộ dữ liệu: {error}</span>
        </div>
      )}

      {/* 1. Header (MetalDashboard structure — flat transparent header, right actions) */}
      <header className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] items-center gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800/80">
        <div className="min-w-0">
          <h1 className={`text-2xl font-bold tracking-tight truncate ${INK}`}>
            {t('overview.welcome')} {userName}
          </h1>
          <p className={`text-sm mt-0.5 truncate ${MUTED}`}>{t('overview.subtitle')}</p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-flow-col sm:auto-cols-max items-center gap-2 justify-self-stretch lg:justify-self-end max-w-full">
          <div className="relative">
            <Calendar size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${MUTED}`} />
            <input
              type="text"
              id="overview-date-range"
              readOnly
              onClick={openCal}
              value={dateRange || t('overview.thisMonth')}
              className={`pl-8 pr-7 py-2 w-full sm:w-40 bg-white dark:bg-slate-800 ${INNER} rounded-full text-xs font-semibold ${INK} cursor-pointer outline-none text-center`}
            />
            <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-xs pointer-events-none ${MUTED}`}>▾</span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="dash-pill hidden sm:inline-grid"
          >
            <Bot size={14} />
            <span>{t('overview.aiSummary')}</span>
          </button>

          <button
            type="button"
            onClick={exportCsv}
            title={isEn ? 'Export CSV' : 'Xuất CSV'}
            aria-label={isEn ? 'Export CSV' : 'Xuất CSV'}
            className="dash-pill"
          >
            <Download size={14} />
          </button>

          <button
            type="button"
            onClick={() => navigate('/tasks?action=new')}
            className="btn-add-new relative inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white shadow-sm cursor-pointer"
          >
            <Plus size={14} />
            <span>{isEn ? 'New task' : 'Tạo việc mới'}</span>
          </button>
        </div>
      </header>

      {/* 2. Pill Filter Bar (MetalDashboard .dash-toolbar-row + .dash-glass-bar) */}
      <section className="dash-toolbar-row" aria-label={isEn ? 'Time filter' : 'Bộ lọc thời gian'}>
        <div className="dash-glass-bar" role="group" aria-label={isEn ? 'Select period' : 'Chọn kỳ báo cáo'}>
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="dash-pill"
              data-period={item.id}
              aria-pressed={period === item.id}
              onClick={() => setPeriod(item.id)}
            >
              {isEn ? item.labelEn : item.labelVi}
            </button>
          ))}
        </div>
        <div className="dash-kpi-meta font-mono text-[11px] uppercase tracking-wider justify-self-start sm:justify-self-end">
          {done}/{created} {isEn ? 'tasks' : 'hạng mục'} · {donePct}%
        </div>
      </section>

      {/* 3. Selectable 4-column Metal KPI Grid (MetalDashboard .dash-kpi-grid) */}
      <section className="dash-kpi-grid" aria-label={isEn ? 'Key metrics' : 'Chỉ số trọng tâm'}>
        {kpis.map((kpi) => {
          const isSelected = selectedKpi === kpi.id;
          return (
            <button
              key={kpi.id}
              type="button"
              className="dash-kpi-card"
              data-selected={isSelected}
              onClick={() => setSelectedKpi(kpi.id)}
              onDoubleClick={() => navigate(kpi.route)}
            >
              <div className="dash-kpi-head">
                <span className="dash-kpi-label">{kpi.label}</span>
                <StatusBadge label={kpi.badge.label} status={kpi.badge.status} />
              </div>
              <p className="dash-kpi-value tabular-nums">{kpi.value}</p>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="dash-kpi-meta truncate">{kpi.detail}</span>
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(kpi.route);
                  }}
                  className={`inline-grid grid-flow-col auto-cols-max items-center gap-0.5 text-[11px] font-bold ${LINK}`}
                >
                  {isEn ? 'Open' : 'Mở'} <ChevronRight size={12} />
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 4. Operational Table Panel (MetalDashboard .dash-panel + .dash-table) */}
      <section className="dash-panel" aria-label={isEn ? 'Operational tasks' : 'Danh sách hạng mục vận hành'}>
        <div className="dash-panel-head">
          <h2 className="dash-panel-title">
            {isEn ? 'Operational Tasks' : 'Danh sách hạng mục vận hành'}
          </h2>
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-semibold ${LINK} cursor-pointer`}
          >
            <span>{t('common.all')}</span>
            <ChevronRight size={13} />
          </button>
        </div>
        <div className="dash-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>{isEn ? 'Code' : 'Mã'}</th>
                <th>{isEn ? 'Task' : 'Hạng mục'}</th>
                <th>{isEn ? 'Owner' : 'Phụ trách'}</th>
                <th>{isEn ? 'Due' : 'Hạn chót'}</th>
                <th>{isEn ? 'Status' : 'Trạng thái'}</th>
                <th>{isEn ? 'Progress' : 'Tiến độ'}</th>
              </tr>
            </thead>
            <tbody>
              {operationalRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className={`py-8 text-center text-sm ${MUTED}`}>
                    {t('dashboard.noUpcoming')}
                  </td>
                </tr>
              ) : (
                operationalRows.map((row) => (
                  <tr
                    key={row.rawId}
                    onClick={() => navigate(`/tasks?task=${row.rawId}`)}
                    className="cursor-pointer"
                  >
                    <td className="font-mono text-xs tabular-nums">{row.id}</td>
                    <td className="font-semibold">{row.title}</td>
                    <td>{row.owner}</td>
                    <td className="tabular-nums text-xs">{row.due}</td>
                    <td>
                      <StatusBadge label={row.badge.label} status={row.badge.status} />
                    </td>
                    <td className="tabular-nums font-semibold">{row.progress}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Charts & Borrow Approvals (100% CSS Grid, Zero Flexbox) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className={`${PANEL} p-5 xl:col-span-2`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 mb-3">
            <div className="min-w-0">
              <p className={LABEL}>{t('overview.taskStatus')}</p>
              <p className={`text-sm mt-1 ${INK}`}>
                <b className="text-2xl tabular-nums">{donePct}%</b>{' '}
                <span className={MUTED}>completed · {done}/{created} tasks</span>
              </p>
            </div>
            <div className={`grid grid-flow-col auto-cols-max items-center gap-4 text-xs font-semibold ${MUTED}`}>
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                {t('overview.created')}
              </span>
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                {t('overview.done')}
              </span>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={taskStatusData} margin={{ left: -20, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="colorCreated" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={isDark ? '#38bdf8' : '#002e6d'} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={isDark ? '#38bdf8' : '#002e6d'} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={grid} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: axis, fontSize: 12 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: axis, fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="created" stroke={isDark ? '#38bdf8' : '#002e6d'} fill="url(#colorCreated)" strokeWidth={2.5} />
                <Area type="monotone" dataKey="done" stroke="#45a894" fill="transparent" strokeDasharray="5 5" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${PANEL} p-5 grid grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-2`}>
          <p className={LABEL}>{t('overview.upcoming')}</p>
          <p className={`text-sm ${MUTED}`}>Tasks due per day</p>
          <div className="h-40 mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekData} margin={{ left: -28, right: 4, top: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={grid} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: axis, fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: axis, fontSize: 11 }} allowDecimals={false} />
                <Tooltip cursor={{ fill: isDark ? '#1e293b' : '#f3f7fd' }} contentStyle={tooltipStyle} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {weekData.map((d, i) => (
                    <Cell key={i} fill={d.today ? '#d9435a' : d.count >= 4 ? '#f5a524' : isDark ? '#38bdf8' : '#002e6d'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className={`grid grid-flow-col auto-cols-max gap-3 text-[10px] font-semibold ${MUTED}`}>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
              <i className="w-2 h-2 rounded-sm bg-red-500" />Today
            </span>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
              <i className="w-2 h-2 rounded-sm bg-amber-500" />Heavy
            </span>
            <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1">
              <i className="w-2 h-2 rounded-sm bg-[#002e6d] dark:bg-sky-400" />Normal
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Asset utilisation */}
        <div className={`${PANEL} p-5`}>
          <p className={`${LABEL} mb-3`}>{t('overview.assetUtil')}</p>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
            <div className="h-28 w-28 shrink-0 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={assetUtilization} innerRadius={34} outerRadius={52} paddingAngle={3} dataKey="value" stroke="none">
                    {assetUtilization.map((entry, index) => (
                      <Cell key={index} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 grid place-items-center pointer-events-none">
                {(() => {
                  const total = assetUtilization.reduce((sum, a) => sum + a.value, 0);
                  const borrowed = assetUtilization.find((a) => a.name === 'Borrowed')?.value || 0;
                  const pct = total === 0 ? 0 : Math.round((borrowed / total) * 100);
                  return <span className={`text-lg font-bold tabular-nums ${INK}`}>{pct}%</span>;
                })()}
              </div>
            </div>
            <div className="min-w-0 space-y-2.5">
              {assetUtilization.map((a) => (
                <div key={a.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center text-sm gap-2">
                  <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-2 truncate ${INK}`}>
                    {a.name}
                  </span>
                  <b className={`tabular-nums ${INK}`}>{a.value}%</b>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Borrow Approvals */}
        <div className={`${PANEL} p-5`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 mb-3">
            <p className={LABEL}>{t('overview.recentBorrow')}</p>
            {pendingApprovals > 0 && (
              <StatusBadge label={`${pendingApprovals} ${t('borrow.statusPending').toLowerCase()}`} status="info" />
            )}
          </div>
          <div className="space-y-2">
            {data.recentRequests.length === 0 ? (
              <div className={`py-6 text-center text-sm ${MUTED}`}>{t('borrow.noRequests')}</div>
            ) : (
              data.recentRequests.slice(0, 2).map((req, i) => (
                <div key={req.id || i} className={`${INNER} rounded-[12px] p-3`}>
                  <p className={`text-sm ${INK}`}>
                    <b>{req.requester?.name}</b> {t('overview.wantsToBorrow')} <b>{req.asset?.name}</b>
                  </p>
                  <p className={`text-xs mt-0.5 inline-grid grid-flow-col auto-cols-max items-center gap-1 ${MUTED}`}>
                    <Clock size={11} /> {t('overview.due')}: {displayDate(req.due_date)}
                  </p>
                  {req.approval_status === 'pending' && canAdmin ? (
                    <div className="grid grid-cols-2 gap-2 mt-2.5">
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(req.id, 'approve')}
                        className="bg-emerald-600 hover:opacity-90 text-white py-1.5 rounded-[8px] text-xs font-semibold transition-opacity cursor-pointer"
                      >
                        {t('overview.approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateStatus(req.id, 'reject')}
                        className={`bg-white dark:bg-slate-700 ${INNER} ${INK} py-1.5 rounded-[8px] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-600 transition-colors cursor-pointer`}
                      >
                        {t('overview.reject')}
                      </button>
                    </div>
                  ) : req.returned_at ? (
                    <p className="mt-2 inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-bold text-slate-500">
                      <CheckCircle size={13} /> {t('borrow.statusReturned')}
                    </p>
                  ) : req.approval_status === 'approved' ? (
                    <p className="mt-2 inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-bold text-emerald-600">
                      <CheckCircle size={13} /> {t('overview.approved')}
                    </p>
                  ) : req.approval_status === 'pending' ? (
                    <p className="mt-2 inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-bold text-amber-600">
                      <Clock size={13} /> {t('borrow.statusPending')}
                    </p>
                  ) : (
                    <p className="mt-2 inline-grid grid-flow-col auto-cols-max items-center gap-1 text-xs font-bold text-red-500">
                      <XCircle size={13} /> {t('borrow.statusRejected')}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
