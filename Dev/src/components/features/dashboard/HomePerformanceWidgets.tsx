import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../../store/authStore';
import { useUiStore } from '../../../store/uiStore';
import { useWorkspaceData } from '../../../hooks/useWorkspaceData';
import { useRememberedState } from '../../../hooks/useRememberedState';
import { useTranslation } from '../../../i18n/translations';
import { isDepartmentLeader } from '../../../lib/roleScope';
import { taskActive } from '../../../lib/taskTracking';
import { taskOwningDepartment, useDashboardPerformance } from '../../../hooks/useDashboardPerformance';
import { DashboardAllocationChart } from './DashboardAllocationChart';
import {
  DashboardActivityHistory,
  type ActivityDensity,
} from './DashboardActivityHistory';
import { Avatar } from '../../common/Avatar';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Info,
  Search,
  Users,
} from '../../common/icons';

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfCurrentWeek(): Date {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function useHomePerformanceState(enabled: boolean, statusFilter: string = 'all') {
  const navigate = useNavigate();
  const isDark = useUiStore((state) => state.theme) === 'dark';
  const profile = useAuthStore((state) => state.profile);
  const { tasks: allTasks, users, loading } = useWorkspaceData();

  const ownDepartment = isDepartmentLeader(profile) ? profile?.department_id : null;
  const restrictDepartment = isDepartmentLeader(profile);

  const tasks = useMemo(() => {
    if (!enabled) return [];
    const todayStr = toYmd(new Date());
    return allTasks.filter((task) => {
      if (!taskActive(task)) return false;
      if (restrictDepartment && !(ownDepartment && taskOwningDepartment(task) === ownDepartment)) return false;
      if (statusFilter !== 'all') {
        const st = String(task.status || '').toLowerCase();
        const done = st === 'done' || st === 'completed';
        if (statusFilter === 'open' && done) return false;
        if (statusFilter === 'done' && !done) return false;
        if (statusFilter === 'overdue') {
          const due = String(task.due_date || '').slice(0, 10);
          if (done || !due || due >= todayStr) return false;
        }
      }
      return true;
    });
  }, [enabled, allTasks, ownDepartment, restrictDepartment, statusFilter]);

  const scopedUsers = useMemo(() => {
    if (!restrictDepartment || !ownDepartment) return users;
    return users.filter((user) => user.department_id === ownDepartment);
  }, [users, restrictDepartment, ownDepartment]);

  const defaultScope = ownDepartment ? `dept-${ownDepartment}` : 's1';
  const [activeId, setActiveId] = useRememberedState('dashboard.activeScope', defaultScope);

  useEffect(() => {
    if (ownDepartment && (!activeId || activeId === 's1')) {
      setActiveId(`dept-${ownDepartment}`);
    }
  }, [ownDepartment, activeId, setActiveId]);

  const [range, setRange] = useRememberedState<'weekly' | 'custom'>('dashboard.range', 'weekly');
  const [customStart, setCustomStart] = useRememberedState(
    'dashboard.customStart',
    toYmd(startOfCurrentWeek())
  );
  const [customEnd, setCustomEnd] = useRememberedState(
    'dashboard.customEnd',
    (() => {
      const value = startOfCurrentWeek();
      value.setDate(value.getDate() + 6);
      return toYmd(value);
    })()
  );
  const [search, setSearch] = useState('');

  const perf = useDashboardPerformance(
    tasks,
    scopedUsers,
    activeId,
    range,
    customStart,
    customEnd,
    search
  );

  const openFilteredTasks = (statusParam?: string) => {
    if (!perf.s) return;
    const query = new URLSearchParams({ start: perf.rangeStart, end: perf.rangeEnd });
    if (statusParam) query.set('status', statusParam);
    if (ownDepartment) query.set('department_id', ownDepartment);
    if (perf.s.type === 'staff') query.set('assignee', perf.s.id.slice(5));
    if (perf.s.type === 'department') query.set('department_id', perf.s.id.slice(5));
    if (perf.s.type === 'project') {
      query.set(
        perf.s.id.startsWith('campaign-') ? 'campaign_id' : 'project_id',
        perf.s.id.slice(perf.s.id.indexOf('-') + 1)
      );
    }
    navigate(`/tasks?${query}`);
  };

  return {
    ...perf,
    users,
    loading,
    isDark,
    activeId,
    setActiveId,
    range,
    setRange,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    search,
    setSearch,
    openFilteredTasks,
  };
}

type HomePerfModel = ReturnType<typeof useHomePerformanceState>;

export const StaffSpotlightScopePicker: React.FC<{ model: HomePerfModel }> = ({ model }) => {
  const { t } = useTranslation();
  const { s, activeId, setActiveId, filteredDepts, search, setSearch } = model;
  const [showSearch, setShowSearch] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showSearch) return;
    const clickOut = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearch(false);
      }
    };
    document.addEventListener('mousedown', clickOut);
    return () => document.removeEventListener('mousedown', clickOut);
  }, [showSearch]);

  if (!s) return null;

  return (
    <div className="relative z-20" ref={searchRef}>
      <button
        type="button"
        onClick={() => setShowSearch((prev) => !prev)}
        title={s.type === 'department' ? s.name : t('dashboard.selectDept')}
        className={`hw-action-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 h-7 px-2.5 rounded-[8px] text-[11px] font-semibold shadow-2xs transition-all cursor-pointer ${
          showSearch
            ? 'bg-[#002e6d] text-white border border-[#002e6d] hover:bg-[#002558] dark:bg-sky-500 dark:text-slate-950 dark:border-sky-400 dark:hover:bg-sky-400'
            : 'bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50'
        }`}
      >
        <Users size={12} className="text-current shrink-0" />
        <span className="hw-action-label max-w-[140px] truncate">
          {s.type === 'department' ? s.name : t('dashboard.selectDept')}
        </span>
        <ChevronDown size={12} className="text-current opacity-80 shrink-0" />
      </button>

      {showSearch && (
        <div className="dropdown-liquid-glass absolute right-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0a192f] border border-gray-200 dark:border-slate-700/80 rounded-[10px] shadow-xl overflow-hidden grid grid-cols-1 z-50">
          <div className="p-2 border-b border-gray-100 dark:border-slate-800">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                placeholder={t('dashboard.searchDept')}
                className="w-full bg-gray-50 dark:bg-[#071325] border border-gray-200 dark:border-slate-700/80 rounded-[6px] pl-8 pr-2.5 py-1 text-xs outline-none text-slate-900 dark:text-white"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-52 overflow-auto p-1 custom-scrollbar">
            {filteredDepts.length > 0 ? (
              filteredDepts.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setActiveId(d.id);
                    setShowSearch(false);
                    setSearch('');
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-1 cursor-pointer ${
                    d.id === activeId
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-[#002e6d] dark:text-sky-300 font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span className="truncate">{d.name}</span>
                </button>
              ))
            ) : (
              <div className="p-3 text-center text-xs text-slate-400">{t('dashboard.noDeptFound')}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const StaffSpotlightWidget: React.FC<{ model: HomePerfModel }> = ({ model }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { s, pct, isDark, openFilteredTasks } = model;

  if (!s) {
    return <div className="py-8 text-center text-xs text-slate-400">{t('common.noData')}</div>;
  }

  const trackOrbit = isDark ? '#334155' : '#e8eff8';

  return (
    <div className="hw-spotlight-card gap-3 min-w-0">
      {/* Avatar + Name + Role */}
      <div className="grid justify-items-center text-center gap-1.5 py-1">
        <div className="relative w-[82px] h-[82px] grid place-items-center">
          <svg
            viewBox="0 0 82 82"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="spotlightRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>
            <circle
              cx="41"
              cy="41"
              r="37"
              fill="none"
              stroke={trackOrbit}
              strokeWidth="4.5"
            />
            <circle
              cx="41"
              cy="41"
              r="37"
              fill="none"
              stroke="url(#spotlightRingGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 37}
              strokeDashoffset={2 * Math.PI * 37 * (1 - Math.max(0, Math.min(100, pct)) / 100)}
            />
          </svg>
          <Avatar
            name={s.name}
            src={s.avatar_url || undefined}
            className="w-[68px] h-[68px] rounded-full bg-blue-50 dark:bg-slate-700 border-2 border-white dark:border-slate-800 text-2xl text-slate-900 dark:text-white shadow-xs"
          />
          <span className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full bg-emerald-600 border-2 border-white dark:border-slate-800 grid place-items-center text-white shadow-xs">
            <Check size={12} strokeWidth={3} />
          </span>
        </div>
        <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate max-w-full">
          {s.name}
        </h3>
        <div className="text-xs font-semibold text-blue-600 dark:text-sky-400">{s.role}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.dept}</div>
      </div>

      {/* 3 KPI Counts */}
      <div className="grid grid-cols-3 gap-2 bg-slate-100/85 dark:bg-slate-800/80 rounded-[11px] p-2 border border-slate-200/90 dark:border-slate-700/80">
        {[
          { val: s.open, label: t('dashboard.openTasks'), key: 'open', cls: 'text-blue-600 dark:text-sky-400', hoverCls: 'hover:border-blue-300/80 dark:hover:border-sky-500/40' },
          { val: s.done, label: t('dashboard.doneTasks'), key: 'done', cls: 'text-emerald-600 dark:text-emerald-400', hoverCls: 'hover:border-emerald-300/80 dark:hover:border-emerald-500/40' },
          { val: s.projects, label: s.projectsLabel, key: 'projects', cls: 'text-violet-600 dark:text-violet-400', hoverCls: 'hover:border-violet-300/80 dark:hover:border-violet-500/40' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              if (item.key === 'open') openFilteredTasks('open');
              else if (item.key === 'done') openFilteredTasks('completed');
              else navigate('/projects');
            }}
            className={`grid justify-items-center py-1.5 px-1 rounded-[8px] bg-white/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs ${item.hoverCls} transition-all cursor-pointer`}
          >
            <strong className={`text-lg font-bold tabular-nums ${item.cls}`}>{item.val}</strong>
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-full">
              {item.label}
            </span>
          </button>
        ))}
      </div>

      {/* Detail CTA */}
      <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={() => openFilteredTasks('all')}
          className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:underline cursor-pointer"
        >
          <span>{t('dashboard.viewAllTasks', { count: s.total })}</span>
          <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
};

export const CompletionAllocationWidget: React.FC<{ model: HomePerfModel }> = ({ model }) => {
  const { t } = useTranslation();
  const { s, pct, isDark, rangeStart, rangeEnd, range, setRange, customStart, setCustomStart, customEnd, setCustomEnd, chartData } = model;

  if (!s) {
    return <div className="py-8 text-center text-xs text-slate-400">{t('common.noData')}</div>;
  }

  const trackRing = isDark ? '#334155' : '#edf3f8';

  return (
    <div className="hw-perf-layout min-w-0">
      <div className="hw-perf-top min-w-0">
        {/* Completion Progress */}
      <div className="border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/75 dark:bg-slate-800/60 rounded-[12px] p-3 grid content-between gap-2 min-w-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <strong className="text-xs font-bold text-slate-900 dark:text-white">
            {t('dashboard.completionProgress')}
          </strong>
          <Info size={13} className="text-slate-400" />
        </div>
        <div className="relative w-[96px] h-[96px] mx-auto grid place-items-center">
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full -rotate-90"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="completionRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke={trackRing}
              strokeWidth="8.5"
            />
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="url(#completionRingGrad)"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 40}
              strokeDashoffset={2 * Math.PI * 40 * (1 - Math.max(0, Math.min(100, pct)) / 100)}
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center content-center text-center">
            <strong className="text-xl leading-none font-bold tabular-nums text-slate-900 dark:text-white">
              {pct}
              <small className="text-xs font-semibold">%</small>
            </strong>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dashboard.completed')}
            </span>
          </div>
        </div>
        <div className="justify-self-center inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            {s.done} / {s.total}
          </span>
          <span className="text-slate-400 dark:text-slate-500">{t('dashboard.assignedTasks')}</span>
        </div>
      </div>

      {/* Accelerate Progress */}
      <div className="border border-rose-200/80 dark:border-rose-900/60 rounded-[12px] p-3 grid content-between gap-2 min-w-0 bg-gradient-to-br from-white to-rose-50/75 dark:from-slate-800/80 dark:to-rose-950/35">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <strong className="text-xs font-bold text-slate-900 dark:text-white">
            {t('dashboard.accelerateProgress')}
          </strong>
          <Clock size={13} className="text-rose-500 dark:text-rose-400" />
        </div>
        <div className="grid grid-flow-col auto-cols-max items-baseline gap-2">
          <div className="text-3xl leading-none font-bold tabular-nums text-[#b0364b] dark:text-rose-400">
            {s.overdue}
          </div>
          <span className="inline-block text-[11px] font-semibold text-[#b0364b] bg-rose-100/80 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-200/70 dark:border-rose-500/30 rounded-full px-2 py-0.5">
            {t('dashboard.overdueTasks')}
          </span>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-amber-700 dark:text-amber-300 truncate">{t('dashboard.dueIn3Days')}</span>
            <b className="px-1.5 py-0.5 rounded-md bg-white/85 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px] font-bold tabular-nums text-slate-900 dark:text-white">
              {s.due3}
            </b>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-rose-700 dark:text-rose-300 truncate">{t('dashboard.highPriority')}</span>
            <b className="px-1.5 py-0.5 rounded-md bg-white/85 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px] font-bold tabular-nums text-slate-900 dark:text-white">
              {s.urgent}
            </b>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="text-slate-600 dark:text-slate-300 truncate">{t('dashboard.noDeadline')}</span>
            <b className="px-1.5 py-0.5 rounded-md bg-white/85 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px] font-bold tabular-nums text-slate-900 dark:text-white">
              {s.noDeadline}
            </b>
          </div>
        </div>
      </div>

      </div>

      {/* Allocation Schedule */}
      <div className="min-w-0 min-h-[160px] h-full grid">
        <DashboardAllocationChart
          name={s.name}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          range={range}
          setRange={setRange}
          customStart={customStart}
          setCustomStart={setCustomStart}
          customEnd={customEnd}
          setCustomEnd={setCustomEnd}
          isDark={isDark}
          chartData={chartData}
        />
      </div>
    </div>
  );
};

export const ActivityHistoryWidget: React.FC<{
  model: HomePerfModel;
  density: ActivityDensity;
}> = ({ model, density }) => {
  return <DashboardActivityHistory users={model.users} embeddedInWidget density={density} />;
};

export const UpcomingProjectsWidget: React.FC<{
  model: HomePerfModel;
  onOpenParent?: (parent: { kind: 'project' | 'campaign'; id: string; name: string }) => void;
  onOpenTask?: (taskId: string) => void;
}> = ({ model, onOpenParent, onOpenTask }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { upcomingProjects, activeId, setActiveId } = model;

  return (
    <div className="grid gap-2.5 min-w-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('dashboard.upcomingDesc')}</p>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-[#b7791f] border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
          {t('dashboard.urgentBadge')}
        </span>
      </div>

      <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar">
        {upcomingProjects.length ? (
          upcomingProjects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                if (p.parentKey && onOpenParent) {
                  const kind = p.parentKey.startsWith('campaign-') ? 'campaign' : 'project';
                  const id = p.parentKey.slice(p.parentKey.indexOf('-') + 1);
                  onOpenParent({ kind, id, name: p.name });
                } else if (onOpenTask) {
                  onOpenTask(String(p.id));
                } else if (p.parentKey) {
                  setActiveId(p.parentKey);
                } else {
                  navigate(`/tasks?task=${encodeURIComponent(p.id)}`);
                }
              }}
              className={`w-full text-left bg-gray-50/80 dark:bg-slate-800/60 transition-all border ${
                activeId === p.parentKey
                  ? 'border-blue-400 dark:border-sky-500 ring-1 ring-blue-400 dark:ring-sky-500'
                  : 'border-gray-200 dark:border-slate-700/80'
              } rounded-[8px] p-3 cursor-pointer`}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center text-xs mb-1.5">
                <b className="text-slate-900 dark:text-white truncate">{p.code}</b>
                <span
                  className={`px-1.5 py-0.5 rounded-md font-semibold text-[11px] ${
                    p.priority === 'High' || p.priority === 'Urgent'
                      ? 'bg-red-50 text-red-600 dark:bg-rose-500/15 dark:text-rose-300'
                      : 'bg-amber-50 text-[#b7791f] dark:bg-amber-500/15 dark:text-amber-300'
                  }`}
                >
                  {p.priority}
                </span>
              </div>
              <h4 className="text-sm font-bold truncate text-slate-900 dark:text-white">{p.name}</h4>
              <div className="text-xs mt-1 text-slate-500 dark:text-slate-400">{p.dept}</div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center mt-2.5 text-xs">
                <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Calendar size={12} className="text-[#b7791f] dark:text-amber-400" />
                  <span>{p.date}</span>
                </div>
                <span
                  className={`font-semibold ${
                    p.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {p.dueStr}
                </span>
              </div>
            </button>
          ))
        ) : (
          <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noUpcoming')}</p>
        )}
      </div>
    </div>
  );
};
