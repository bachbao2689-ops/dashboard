import {FilterPopover} from '../../common/filters/FilterPopover';
import {ActionButton} from '../../common/ActionButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Bell, BellOff, CalendarDays, CheckCircle2, LayoutGrid, List, ChevronDown, ChevronLeft, ChevronRight, FileText, FolderKanban, Megaphone, RefreshCw, RotateCcw } from 'lucide-react';
import type { CalendarItem } from '../../../lib/profileCalendar';
import { calendarKindLabel, formatCalendarDay, isCalendarDone, isCalendarOverdue, localDay, monthDays, occursOnCalendar } from '../../../lib/profileCalendar';
import type { CalendarNotification } from '../../../hooks/useProfileCalendar';
import { NotificationLog } from './NotificationLog';
import { ProfileBoardView } from './ProfileBoardView';
import { Avatar } from '../../common/Avatar';
import { SearchInput, StatusFilterDropdown } from '../../common/filters';
import { useTranslation } from '../../../i18n/translations';
import { useUiStore } from '../../../store/uiStore';
import { useRememberedState } from '../../../hooks/useRememberedState';
import { useAuthStore } from '../../../store/authStore';
import { isGlobalManager, isDepartmentLeader } from '../../../lib/roleScope';
import toast from 'react-hot-toast';
import {
  resolveBoardDropStatus,
  updateProfileBoardItemStatus,
  type ProfileBoardColumnKey,
  type BoardStatusTarget,
} from '../../../services/profileBoardActions';
import { getStatusLabel, getStatusBadgeVisual } from '../../../utils/statusTheme';
import './ProfileCalendar.css';

interface Props {
  items: CalendarItem[];
  notifications: CalendarNotification[];
  loading: boolean;
  error: string | null;
  updatedAt: Date | null;
  onRefresh: () => void;
  onOpen: (item: CalendarItem) => void;
  onReport: () => void;
  reportOpen: boolean;
  includeTeamNotifications: boolean;
  extraFilters?: React.ReactNode;
}

const filterIds = ['all', 'task', 'project', 'campaign'] as const;
const rangeIds = ['today', 'three', 'week', 'month'] as const;
type CalendarRange = (typeof rangeIds)[number] | 'custom';
const iconFor = (item: CalendarItem) => item.kind === 'project' ? FolderKanban : item.kind === 'campaign' ? Megaphone : FileText;
const category = (item: CalendarItem) => item.kind.includes('subtask') ? 'task' : item.kind;
const eventColor = (item: CalendarItem, today: string) => isCalendarDone(item.status)
  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-transparent dark:!bg-[#9dff9633] dark:!text-[#63f858]'
  : isCalendarOverdue(item, today)
    ? 'border-red-200 bg-red-50 text-red-700 dark:border-transparent dark:!bg-[#ff002033] dark:!text-[#ff324b]'
    : item.kind === 'campaign' || item.kind === 'campaign_subtask'
      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-transparent dark:!bg-[#c48a0085] dark:!text-[#ffb500]'
      : item.kind === 'project' || item.kind === 'project_subtask'
        ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-transparent dark:!bg-[#6c2bff33] dark:!text-white'
        : 'border-blue-200 bg-blue-50 text-primary dark:border-transparent dark:!bg-[#8ad5ff30] dark:!text-[#61baff]';

export function ProfileCalendar({ items, notifications, loading, error, updatedAt, onRefresh, onOpen, onReport, reportOpen, includeTeamNotifications, extraFilters }: Props) {
  const { t, lang } = useTranslation();
  const notificationsMuted = useUiStore(s => s.notificationsMuted);
  const ranges = useMemo(() => [
    { id: 'today' as const, label: t('profile.rangeToday') },
    { id: 'three' as const, label: t('profile.rangeThreeDays') },
    { id: 'week' as const, label: t('profile.rangeOneWeek') },
    { id: 'month' as const, label: t('profile.rangeOneMonth') },
  ], [t]);
  const [today, setToday] = useState(() => localDay(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setToday(localDay(new Date())), 60000);
    return () => clearInterval(timer);
  }, []);
  const [cursor, setCursor] = useState(() => new Date());
  const [range, setRange] = useState<CalendarRange>('month');
  const [viewMode, setViewMode] = useState<'board' | 'grid' | 'list'>('board');
  const [rangeOpen, setRangeOpen] = useState(false);
  const [customStart, setCustomStart] = useState<Date | null>(null);
  const [customEnd, setCustomEnd] = useState<Date | null>(null);
  const [dragStart, setDragStart] = useState<Date | null>(null);
  const [dragHover, setDragHover] = useState<Date | null>(null);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());
  const [pickerMonth, setPickerMonth] = useState(() => new Date().getMonth());
  const [filter, setFilter] = useRememberedState<(typeof filterIds)[number]>('profile.calendarFilter', 'task');
  const [query, setQuery] = useRememberedState('profile.calendarSearch', '');
  const [showNotifications, setShowNotifications] = useState(false);
  const [status, setStatus] = useRememberedState('profile.calendarStatus', 'all');
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [expandedDays, setExpandedDays] = useState<Set<string>>(() => new Set());
  const [hovered, setHovered] = useState<{ item: CalendarItem; left: number; top: number } | null>(null);
  const rangeMenuRef = useRef<HTMLDivElement>(null);
  const rangePanelRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const monthMenuRef = useRef<HTMLDivElement>(null);
  const monthPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { 
      if (rangeOpen && !rangeMenuRef.current?.contains(event.target as Node) && !rangePanelRef.current?.contains(event.target as Node)) setRangeOpen(false);
      if (monthPickerOpen && !monthMenuRef.current?.contains(event.target as Node) && !monthPanelRef.current?.contains(event.target as Node)) setMonthPickerOpen(false);
      if (showNotifications && !notifRef.current?.contains(event.target as Node) && !notifPanelRef.current?.contains(event.target as Node)) setShowNotifications(false);
    };
    const closeEscape = (event: KeyboardEvent) => { 
      if (event.key === 'Escape') { setRangeOpen(false); setMonthPickerOpen(false); setShowNotifications(false); setStatusDropdownOpen(false); }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeEscape); };
  }, [rangeOpen, monthPickerOpen, showNotifications]);

  const profile = useAuthStore(state => state.profile);
  const [optimisticBoardStatus, setOptimisticBoardStatus] = useState<Record<string, BoardStatusTarget>>({});

  useEffect(() => {
    setOptimisticBoardStatus({});
  }, [updatedAt]);

  const resolvedItems = useMemo(() => {
    if (Object.keys(optimisticBoardStatus).length === 0) return items;
    return items.map((item) => {
      const opt = optimisticBoardStatus[item.key];
      if (!opt) return item;
      return {
        ...item,
        status: opt.status,
        record: {
          ...item.record,
          status: opt.status,
          ...(opt.workflow_status ? { workflow_status: opt.workflow_status } : {}),
        },
      };
    });
  }, [items, optimisticBoardStatus]);

  const preFiltered = useMemo(() => resolvedItems.filter(item => {
    const text = `${item.title} ${item.parentName || ''} ${item.record.task_ref || ''}`.toLocaleLowerCase('vi');
    if (!text.includes(query.trim().toLocaleLowerCase('vi'))) return false;
    
    const s = (item.status || '').toLowerCase();
    const isDeleted = s === 'deleted';
    const isHidden = s === 'hidden' || s === 'archived';
    
    if (status === 'deleted') return isDeleted;
    if (status === 'hidden') return isHidden;
    
    if (isDeleted || isHidden) return false;
    if (status === 'open') return !isCalendarDone(s);
    if (status === 'done') return isCalendarDone(s);
    if (status === 'overdue') return isCalendarOverdue(item, today);
    return true;
  }), [resolvedItems, query, status, today]);

  const days = useMemo(() => monthDays(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const rangeOffset = range === 'week' ? (cursor.getDay() + 6) % 7 : 0;
  const rangeLength = range === 'today' ? 1 : range === 'three' ? 3 : range === 'week' ? 7 : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const rangeStartDate = range === 'custom' && customStart ? customStart : (range === 'month' ? new Date(cursor.getFullYear(), cursor.getMonth(), 1, 12) : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - rangeOffset, 12));
  const rangeEndDate = range === 'custom' && customEnd ? customEnd : (range === 'custom' && customStart ? customStart : (range === 'month' ? new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 12) : new Date(rangeStartDate.getFullYear(), rangeStartDate.getMonth(), rangeStartDate.getDate() + rangeLength - 1, 12)));
  const visibleStart = localDay(rangeStartDate);
  const visibleEnd = localDay(rangeEndDate);

  const matchesVisibleRange = (item: CalendarItem) => {
    if (item.start && item.end && item.start <= visibleEnd && item.end >= visibleStart) return true;
    if (item.due && item.due >= visibleStart && item.due <= visibleEnd) return true;
    if (today >= visibleStart && today <= visibleEnd && occursOnCalendar(item, today, today)) return true;
    if (item.dateBasis === 'none' && range === 'month') return true;
    return false;
  };

  const rangePreFiltered = useMemo(() => preFiltered.filter(matchesVisibleRange), [preFiltered, visibleStart, visibleEnd, today, range]);

  const dynamicTabs = useMemo(() => {
    const countAll = rangePreFiltered.length;
    const countTask = rangePreFiltered.filter(item => category(item) === 'task').length;
    const countProj = rangePreFiltered.filter(item => category(item) === 'project').length;
    const countCamp = rangePreFiltered.filter(item => category(item) === 'campaign').length;
    return [
      { id: 'all' as const, label: t('profile.tabAll', { count: countAll }) },
      { id: 'task' as const, label: t('profile.tabTasks', { count: countTask }) },
      { id: 'project' as const, label: t('profile.tabProjects', { count: countProj }) },
      { id: 'campaign' as const, label: t('profile.tabCampaigns', { count: countCamp }) }
    ];
  }, [rangePreFiltered, t]);

  const rangeItems = useMemo(
    () => rangePreFiltered.filter(item => filter === 'all' || category(item) === filter),
    [rangePreFiltered, filter]
  );

  const filtered = useMemo(
    () => preFiltered.filter(item => filter === 'all' || category(item) === filter),
    [preFiltered, filter]
  );

  const handleBoardMoveItem = async (item: CalendarItem, targetCol: ProfileBoardColumnKey) => {
    const canApprove = Boolean(profile && (isGlobalManager(profile) || isDepartmentLeader(profile)));
    const target = resolveBoardDropStatus(item, targetCol, canApprove);

    // Optimistic update so card immediately moves into target column
    setOptimisticBoardStatus((prev) => ({ ...prev, [item.key]: target }));

    const res = await updateProfileBoardItemStatus(item, target);
    if (!res.ok) {
      // Revert optimistic update
      setOptimisticBoardStatus((prev) => {
        const copy = { ...prev };
        delete copy[item.key];
        return copy;
      });
      toast.error(res.errorMessage || (lang === 'en' ? 'Failed to update status' : 'Không thể cập nhật trạng thái'));
      return;
    }

    const statusLabel =
      targetCol === 'completed'
        ? canApprove
          ? lang === 'en'
            ? 'Completed'
            : 'Hoàn thành'
          : lang === 'en'
          ? 'Submitted for review'
          : 'Đã nộp chờ duyệt'
        : targetCol === 'planning'
        ? lang === 'en'
          ? 'Moved to Planning'
          : 'Chuyển sang Kế hoạch'
        : targetCol === 'draft_on_hold'
        ? lang === 'en'
          ? 'Moved to Draft / On Hold'
          : 'Chuyển sang Nháp / Tồn đọng'
        : lang === 'en'
        ? 'In Progress'
        : 'Đang thực hiện';

    toast.success(statusLabel);
    onRefresh();
  };

  const unread = notifications.filter(notification => !notification.is_read);
  const unreadKeys = new Set(unread.map(notification => `${notification.entity_type}:${notification.entity_id}`));

  const slotMap = useMemo(() => {
    const slots: Record<string, string[]> = {};
    days.forEach(d => { slots[localDay(d)] = []; });
    
    const sorted = [...filtered].sort((a, b) => {
      const aMulti = (a.kind === 'project' || a.kind === 'campaign') && a.start && a.end && a.start !== a.end ? 1 : 0;
      const bMulti = (b.kind === 'project' || b.kind === 'campaign') && b.start && b.end && b.start !== b.end ? 1 : 0;
      if (aMulti !== bMulti) return bMulti - aMulti;
      const startA = a.start || a.due || '9999';
      const startB = b.start || b.due || '9999';
      if (startA !== startB) return startA.localeCompare(startB);
      const endA = a.end || a.due || '0000';
      const endB = b.end || b.due || '0000';
      return endB.localeCompare(endA);
    });

    sorted.forEach(item => {
      const spannedDays = days.map(d => localDay(d)).filter(day => occursOnCalendar(item, day, today));
      if (spannedDays.length === 0) return;
      let slotIndex = 0;
      while(true) {
        let free = true;
        for (const d of spannedDays) {
          if (slots[d][slotIndex] !== undefined) { free = false; break; }
        }
        if (free) break;
        slotIndex++;
      }
      for (const d of spannedDays) {
        while (slots[d].length <= slotIndex) slots[d].push(undefined as any);
        slots[d][slotIndex] = item.key;
      }
    });
    return slots;
  }, [filtered, days, today]);

  const move = (direction: number) => {
    const step = range === 'today' ? 1 : range === 'three' ? 3 : 7;
    const next = range === 'month'
      ? new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1, 12)
      : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + direction * step, 12);
    setCursor(next); setExpandedDays(new Set()); setHovered(null);
  };
  const selectRange = (next: CalendarRange) => { setRange(next); setCursor(new Date()); setRangeOpen(false); setExpandedDays(new Set()); setHovered(null); };
  const selectedRangeLabel = range === 'custom' && customStart && customEnd ? `${formatCalendarDay(localDay(customStart))} - ${formatCalendarDay(localDay(customEnd))}` : range === 'today' && localDay(cursor) !== today ? formatCalendarDay(localDay(cursor)) : ranges.find(option => option.id === range)?.label;
  const periodTitle = lang === 'vi' ? `Tháng ${cursor.getMonth() + 1}, ${cursor.getFullYear()}` : `${cursor.toLocaleString('en-US', { month: 'long' })}, ${cursor.getFullYear()}`;
  const showHover = (item: CalendarItem, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setHovered({ item, left: Math.max(12, Math.min(rect.left, window.innerWidth - 300)), top: rect.bottom + 180 > window.innerHeight ? Math.max(12, rect.top - 172) : rect.bottom + 8 });
  };
  useEffect(() => {
    if (!hovered) return;
    const hide = () => setHovered(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [hovered]);

  const weekdayLabels = lang === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const ownerLabel = (item: CalendarItem) => {
    const members = item.record.memberNames as string[] | undefined;
    return members?.length ? members.join(', ') : item.owner || t('common.unassigned');
  };

  return <section className="profile-calendar card-hub overflow-hidden rounded-xl shadow-sm" aria-label={t('profile.calendarTitle')} aria-busy={loading}>
    <div className="space-y-4 border-b border-gray-100 p-4 dark:border-slate-700 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:!text-white"><CalendarDays size={21} className="text-primary" />{t('profile.calendarTitle')}</h2><p className="mt-1 text-xs text-gray-500">{t('profile.calendarSubtitle')}</p></div>
        <div className="mobile-actions-row flex flex-wrap items-center gap-2">
          <div className="relative" ref={notifRef}>
            <ActionButton badge={unread.length || undefined} label={t('profile.notifications')} icon={notificationsMuted ? <BellOff size={15} /> : <Bell size={15} />} type="button" onClick={() => setShowNotifications(value => !value)} aria-expanded={showNotifications} className={`hover-magnetic-btn magnetic-blue inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 text-xs font-semibold transition-all dark:border-slate-700 ${showNotifications ? 'bg-primary/10 text-primary dark:bg-slate-700 dark:text-blue-300' : 'text-primary hover:bg-primary/5 dark:text-blue-300'}`}>{t('profile.notifications')}</ActionButton>
            {showNotifications && <FilterPopover anchorRef={notifRef} panelRef={notifPanelRef} align="right" onClose={() => setShowNotifications(false)} style={{ overflow: 'hidden' }} className="z-[120] w-[min(360px,calc(100vw-24px))] sm:w-[380px] rounded-2xl shadow-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-150"><NotificationLog
              includeTeam={includeTeamNotifications} 
              inline 
              onClose={() => setShowNotifications(false)} 
              onOpenEntity={(type, id) => {
                const item = items.find(i => i.id === id && i.kind === type);
                if (item) {
                  const d = item.start || item.due;
                  if (d) {
                    const [y, m, dayDate] = d.split('-');
                    setCursor(new Date(Number(y), Number(m) - 1, Number(dayDate), 12));
                    setRange('today');
                    setExpandedDays(current => new Set([...current, localDay(new Date(Number(y), Number(m) - 1, Number(dayDate)))]));
                  }
                  onOpen(item);
                  setShowNotifications(false);
                  return true;
                }
                return false;
              }}
            /></FilterPopover>}
          </div>
          <ActionButton icon={<FileText size={15} />} type="button" onClick={onReport} aria-expanded={reportOpen} className="hover-magnetic-btn magnetic-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-xs font-semibold text-white shadow-sm hover:bg-primary/90">{t('profile.myReport')}</ActionButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="mobile-actions-row inline-flex gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-900/60" aria-label="Loại công việc">
          {dynamicTabs.map(option => {
            let activeClass = 'bg-white text-primary shadow-sm dark:bg-slate-700 dark:!text-white';
            if (option.id === 'task') activeClass = 'bg-blue-50 text-blue-700 shadow-sm dark:bg-blue-900/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50';
            if (option.id === 'project') activeClass = 'bg-violet-50 text-violet-700 shadow-sm dark:bg-violet-900/40 dark:text-violet-300 border border-violet-200 dark:border-violet-800/50';
            if (option.id === 'campaign') activeClass = 'bg-amber-50 text-amber-700 shadow-sm dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50';
            
            return (
              <ActionButton mobileOnlyIcon icon={option.id === 'all' ? <LayoutGrid size={16}/> : option.id === 'task' ? <CheckCircle2 size={16}/> : option.id === 'project' ? <FolderKanban size={16}/> : <Megaphone size={16}/>}
                type="button" 
                key={option.id} 
                aria-pressed={filter === option.id} 
                onClick={() => setFilter(option.id)} 
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${filter === option.id ? activeClass : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`}
              >
                {option.label}
              </ActionButton>
            );
          })}
        </div>
        <div className="mobile-actions-row flex min-w-0 flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t('profile.searchWork')}
            className="w-full sm:w-auto"
          />
          {extraFilters}
          <StatusFilterDropdown
            value={status}
            onChange={setStatus}
            allKey="open"
            label={t('profile.allStatus')}
            options={[
              { key: 'open', label: t('profile.incomplete'), dot: 'bg-blue-500' },
              { key: 'all', label: t('profile.allStatus'), dot: 'bg-gray-400' },
              { key: 'done', label: t('profile.completed'), dot: 'bg-emerald-500' },
              { key: 'overdue', label: t('profile.overdue'), dot: 'bg-rose-500' },
              { key: 'hidden', label: t('profile.archived'), dot: 'bg-slate-500' },
              { key: 'deleted', label: t('profile.deleted'), dot: 'bg-zinc-500' }
            ]}
            isOpen={statusDropdownOpen}
            onToggle={() => setStatusDropdownOpen(!statusDropdownOpen)}
            onClose={() => setStatusDropdownOpen(false)}
          />
          {(Boolean(query) || status !== 'all' || range === 'custom') && (
            <ActionButton icon={<RotateCcw size={13} />}
              type="button"
              onClick={() => {
                setQuery('');
                setStatus('all');
                if (range === 'custom') setRange('month');
              }}
              className="h-9 px-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-500 hover:text-gray-900 dark:hover:text-white text-xs font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              title={t('projects.clearFilters')}
            >

            </ActionButton>
          )}
        </div>
      </div>
    </div>

    {error && <div role="alert" className="flex items-center justify-between gap-3 bg-red-50 px-5 py-3 text-xs text-red-700 dark:bg-red-950/30"><span className="flex items-center gap-2"><AlertCircle size={16} />{error}</span><button type="button" onClick={onRefresh} className="shrink-0 font-semibold underline">Thử lại</button></div>}


    <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setCursor(new Date());
            setRange('today');
          }}
          title={t('profile.rangeToday')}
          className="group relative cursor-pointer block text-left"
        >
          <div className="grid h-12 w-12 shrink-0 place-content-center rounded-xl border border-blue-100 bg-blue-50/60 text-center dark:border-slate-700 dark:bg-slate-900 transition-colors group-hover:bg-blue-100 dark:group-hover:bg-slate-800">
            <span className="text-[9px] font-semibold uppercase text-gray-500">{lang === 'vi' ? `Tháng ${cursor.getMonth() + 1}` : cursor.toLocaleString('en-US', { month: 'short' })}</span>
            <b className="text-lg leading-5 text-primary dark:text-blue-300">{cursor.getDate()}</b>
          </div>
        </button>
        <div className="relative" ref={monthMenuRef}>
          <button type="button" onClick={() => { setPickerYear(cursor.getFullYear()); setMonthPickerOpen(!monthPickerOpen); setRangeOpen(false); }} className="group flex items-center gap-1.5 text-left">
            <p className="text-base font-bold text-gray-900 dark:!text-white transition-colors group-hover:text-primary">{periodTitle}</p>
            <ChevronDown size={14} className="text-gray-400 opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
          <p className="mt-0.5 text-xs text-gray-500">{formatCalendarDay(visibleStart)} – {formatCalendarDay(visibleEnd)} · {t('profile.workItemsCount', { count: rangeItems.length })}</p>
          
          {monthPickerOpen && <FilterPopover anchorRef={monthMenuRef} panelRef={monthPanelRef} align="right" onClose={() => setMonthPickerOpen(false)} className="absolute left-0 top-[calc(100%+8px)] z-[100] w-64 rounded-2xl border border-gray-100 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-800">
            <div className="mb-3 flex items-center justify-between">
              <button type="button" onClick={() => setPickerYear(y => y - 1)} className="rounded-lg p-1 hover:bg-gray-100 dark:hover:bg-slate-700"><ChevronLeft size={16}/></button>
              <span className="font-bold text-gray-900 dark:!text-white">{pickerYear}</span>
              <button type="button" onClick={() => setPickerYear(y => y + 1)} className="rounded-lg p-1 hover:bg-gray-100 dark:hover:bg-slate-700"><ChevronRight size={16}/></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({length: 12}).map((_, i) => (
                <button key={i} type="button" onClick={() => { setCursor(new Date(pickerYear, i, 1)); setMonthPickerOpen(false); }} className={`rounded-xl py-2 text-xs font-semibold transition-colors ${cursor.getMonth() === i && cursor.getFullYear() === pickerYear ? 'bg-primary text-white' : 'text-gray-700 hover:bg-primary/10 dark:text-gray-300 dark:hover:bg-slate-700'}`}>
                  {lang === 'vi' ? `Tháng ${i + 1}` : new Date(2000, i, 1).toLocaleString('en-US', { month: 'short' })}
                </button>
              ))}
            </div>
          </FilterPopover>}
        </div>
      </div>
      <div className="mobile-actions-row flex flex-wrap items-center gap-2">
        <div className="inline-grid grid-flow-col auto-cols-max items-center rounded-xl bg-gray-100 p-1 dark:bg-slate-800 gap-0.5">
          <button
            type="button"
            aria-label={lang === 'vi' ? 'Xem dạng bảng' : 'Board view'}
            title={lang === 'vi' ? 'Xem dạng bảng' : 'Board view'}
            data-mobile-label={lang === 'vi' ? 'Xem dạng bảng' : 'Board view'}
            aria-pressed={viewMode === 'board'}
            onClick={() => setViewMode('board')}
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              viewMode === 'board'
                ? 'bg-white shadow-2xs text-gray-900 dark:bg-slate-700 dark:!text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            aria-label={lang === 'vi' ? 'Xem dạng lịch' : 'Calendar view'}
            title={lang === 'vi' ? 'Xem dạng lịch' : 'Calendar view'}
            data-mobile-label={lang === 'vi' ? 'Xem dạng lịch' : 'Calendar view'}
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-white shadow-2xs text-gray-900 dark:bg-slate-700 dark:!text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            <CalendarDays size={15} />
          </button>
          <button
            type="button"
            aria-label={lang === 'vi' ? 'Xem danh sách' : 'List view'}
            title={lang === 'vi' ? 'Xem danh sách' : 'List view'}
            data-mobile-label={lang === 'vi' ? 'Xem danh sách' : 'List view'}
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white shadow-2xs text-gray-900 dark:bg-slate-700 dark:!text-white'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            <List size={15} />
          </button>
        </div>
        <div className="inline-flex rounded-xl border border-gray-200 dark:border-slate-700"><ActionButton icon={<ChevronLeft size={17} />} type="button" aria-label="Khoảng trước" onClick={() => move(-1)} className="rounded-l-xl p-2.5 hover:bg-primary/5"></ActionButton><div ref={rangeMenuRef} className="relative border-x border-gray-200 dark:border-slate-700">
          <ActionButton icon={<CalendarDays size={16}/>} type="button" onClick={() => { setPickerMonth(cursor.getMonth()); setPickerYear(cursor.getFullYear()); setRangeOpen(value => !value); setMonthPickerOpen(false); }} aria-expanded={rangeOpen} className="flex h-full min-w-[104px] items-center justify-center gap-1.5 px-3 text-xs font-semibold hover:bg-primary/5">
            {selectedRangeLabel}
            <ChevronDown size={14} className={`transition-transform ${rangeOpen ? 'rotate-180' : ''}`} />
          </ActionButton>
          {rangeOpen && <FilterPopover anchorRef={rangeMenuRef} panelRef={rangePanelRef} align="right" onClose={() => setRangeOpen(false)} className="absolute right-0 top-[calc(100%+8px)] z-50 grid w-[280px] grid-cols-1 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-800 sm:w-[320px] sm:grid-cols-[minmax(0,1fr)_8rem]">
            
            {/* Calendar Grid */}
            <div className="p-3 min-w-0">
              <div className="mb-2 grid grid-cols-[auto_1fr_auto] items-center justify-between">
                <button type="button" onClick={() => { let m = pickerMonth - 1; let y = pickerYear; if (m < 0) { m = 11; y--; }; setPickerMonth(m); setPickerYear(y); }} className="rounded-lg p-1 hover:bg-gray-100 dark:hover:bg-slate-700"><ChevronLeft size={14}/></button>
                <span className="text-xs font-bold text-center text-gray-900 dark:!text-white">{lang === 'vi' ? `Tháng ${pickerMonth + 1}, ${pickerYear}` : `${new Date(pickerYear, pickerMonth, 1).toLocaleString('en-US', { month: 'long' })}, ${pickerYear}`}</span>
                <button type="button" onClick={() => { let m = pickerMonth + 1; let y = pickerYear; if (m > 11) { m = 0; y++; }; setPickerMonth(m); setPickerYear(y); }} className="rounded-lg p-1 hover:bg-gray-100 dark:hover:bg-slate-700"><ChevronRight size={14}/></button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {(lang === 'vi' ? ['T2','T3','T4','T5','T6','T7','CN'] : ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']).map(d => <div key={d} className="text-[10px] font-semibold text-gray-400">{d}</div>)}
                {(() => {
                  const daysInMonth = new Date(pickerYear, pickerMonth + 1, 0).getDate();
                  const firstDay = new Date(pickerYear, pickerMonth, 1).getDay();
                  const offset = (firstDay + 6) % 7;
                  const days = [];
                  for (let i = 0; i < offset; i++) days.push(<div key={`e-${i}`} />);
                  
                  const activeStart = dragStart || (range === 'custom' ? customStart : cursor);
                  const activeEnd = dragStart ? dragHover : (range === 'custom' ? customEnd : null);
                  const s = activeStart && activeEnd ? (activeStart < activeEnd ? activeStart : activeEnd) : activeStart;
                  const e = activeStart && activeEnd ? (activeStart > activeEnd ? activeStart : activeEnd) : activeEnd;
                  const sStr = s ? localDay(s) : null;
                  const eStr = e ? localDay(e) : null;

                  for (let i = 1; i <= daysInMonth; i++) {
                    const date = new Date(pickerYear, pickerMonth, i, 12);
                    const dateStr = localDay(date);
                    
                    let isSelected = false;
                    let isRange = false;
                    
                    if (range === 'custom' || dragStart) {
                      if (sStr === dateStr || eStr === dateStr) isSelected = true;
                      if (sStr && eStr && dateStr > sStr && dateStr < eStr) isRange = true;
                    } else if (range === 'today') {
                      isSelected = cursor.getDate() === i && cursor.getMonth() === pickerMonth && cursor.getFullYear() === pickerYear;
                    }
                    
                    days.push(
                      <div key={i} className={`relative ${isRange ? 'bg-primary/10 dark:bg-primary/20' : ''} ${(isSelected && eStr && dateStr === sStr && sStr !== eStr) ? 'rounded-l-full bg-primary/10 dark:bg-primary/20' : ''} ${(isSelected && sStr && dateStr === eStr && sStr !== eStr) ? 'rounded-r-full bg-primary/10 dark:bg-primary/20' : ''}`}>
                        <button type="button" 
                          onPointerEnter={() => { if (dragStart) setDragHover(date); }}
                          onClick={() => {
                            if (!dragStart) {
                              setDragStart(date);
                              setDragHover(date);
                              setRange('custom');
                            } else {
                              let start = dragStart;
                              let end = date;
                              if (end < start) { start = date; end = dragStart; }
                              setCustomStart(start);
                              setCustomEnd(end);
                              setDragStart(null);
                              setDragHover(null);
                              setCursor(start);
                            }
                          }} 
                          className={`relative z-10 h-7 w-full rounded-full text-xs font-medium transition-colors ${isSelected ? 'bg-primary text-white shadow-md' : 'text-gray-700 hover:bg-primary/20 dark:text-gray-200 dark:hover:bg-slate-700'}`}>
                          {i}
                        </button>
                      </div>
                    );
                  }
                  return days;
                })()}
              </div>
            </div>

            {/* Presets */}
            <div className="grid grid-rows-[1fr_auto] border-t border-slate-200/70 bg-[#eef5ff]/40 dark:border-slate-700/80 dark:bg-[#0d1c33]/50 sm:border-l sm:border-t-0">
              <div className="p-2 space-y-1 overflow-y-auto">
                {ranges.map(option => (
                  <button key={option.id} type="button" onClick={() => selectRange(option.id)} className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold ${range === option.id ? 'bg-white text-primary shadow-sm dark:bg-slate-800' : 'text-gray-600 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-slate-700'}`}>
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="p-2 border-t border-gray-200 dark:border-slate-700">
                <button type="button" onClick={() => setRangeOpen(false)} className="w-full rounded-lg bg-primary py-2 text-center text-xs font-semibold text-white shadow-sm transition-colors hover:bg-primary/90">
                  {t('profile.apply')}
                </button>
              </div>
            </div>
            
          </FilterPopover>}
        </div><ActionButton icon={<ChevronRight size={17} />} type="button" aria-label="Khoảng sau" onClick={() => move(1)} className="rounded-r-xl p-2.5 hover:bg-primary/5"></ActionButton></div><ActionButton icon={<RefreshCw size={16} className={loading ? 'animate-spin' : ''} />} type="button" aria-label="Đồng bộ lịch" title="Đồng bộ lịch" disabled={loading} onClick={onRefresh} className="rounded-xl p-2.5 text-gray-400 hover:bg-primary/5 hover:text-primary"></ActionButton></div>
    </div>

    {loading && !updatedAt ? (
      <div role="status" className="grid min-h-72 place-items-center text-sm text-gray-400">
        {t('profile.loadingCalendar')}
      </div>
    ) : viewMode === 'board' ? (
      <div className="p-3 sm:p-4">
        <ProfileBoardView
          items={rangeItems}
          today={today}
          unreadKeys={unreadKeys}
          lang={lang}
          onOpen={onOpen}
          onMoveItem={handleBoardMoveItem}
          emptyLabel={t('profile.noTasksInRange')}
        />
      </div>
    ) : viewMode === 'grid' ? (
      <>
      <div className="grid grid-cols-7 border-y border-gray-100 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900">{weekdayLabels.map((day, index) => <div key={`${day}-${index}`} className="py-2 text-center text-xs font-semibold text-gray-500">{day}</div>)}</div>
      <div className="calendar-days grid grid-cols-7">{days.map(date => {
        const day = localDay(date);
        const dayKeys = slotMap[day] || [];
        const itemsMap = new Map(filtered.map(i => [i.key, i]));
        const rows = dayKeys.map(k => k ? (itemsMap.get(k) || null) : null);
        const actualItemCount = rows.filter(Boolean).length;
        
        const muted = date.getMonth() !== cursor.getMonth();
        const inSelectedRange = day >= visibleStart && day <= visibleEnd;
        const visibleRows = expandedDays.has(day) ? rows : rows.slice(0, 3);
        const visibleItemCount = visibleRows.filter(Boolean).length;
        const hiddenCount = actualItemCount - visibleItemCount;
        const isSelectedRange = inSelectedRange && range !== 'month';
        const isRangeStart = day === visibleStart || date.getDay() === 1;
        const isRangeEnd = day === visibleEnd || date.getDay() === 0;

        return <div key={day} className={`calendar-day relative min-w-0 border-b border-r border-gray-100 p-2 dark:border-slate-800 ${!isSelectedRange && day === today ? 'bg-blue-50/40 ring-1 ring-inset ring-primary/25 dark:bg-slate-800 dark:ring-slate-700' : muted ? 'bg-slate-50/70 dark:bg-slate-950' : 'bg-white/40 dark:bg-slate-900'}`}>
          {isSelectedRange && (
            <div className={`absolute inset-0 pointer-events-none z-0 border-y border-primary/40 bg-blue-50/60 dark:border-primary/40 dark:bg-blue-900/20 ${isRangeStart ? 'border-l' : 'border-l-0'} ${isRangeEnd ? 'border-r' : 'border-r-0 -mr-[1px]'}`} />
          )}
          <div className="relative z-10 mb-2 flex items-center gap-2"><span className={`grid h-7 w-7 place-items-center rounded-lg text-xs font-semibold ${day === today ? 'bg-primary text-white' : muted ? 'text-gray-400' : 'text-gray-700 dark:text-gray-200'}`}>{date.getDate()}</span></div>
          <div className="relative z-10 calendar-event-list space-y-1">{visibleRows.map((item, index) => {
            if (!item) return <div key={`empty-${index}`} className="h-[26px]" />;
            
            const Icon = iconFor(item);
            const isMultiDay = item.start && item.end && item.start !== item.end;
            
            if (!isMultiDay) {
              return <button key={item.key} type="button" onMouseEnter={event => showHover(item, event.currentTarget)} onMouseLeave={() => setHovered(null)} onFocus={event => showHover(item, event.currentTarget)} onBlur={() => setHovered(null)} onClick={() => onOpen(item)} className={`flex h-[26px] w-full min-w-0 items-center gap-1 rounded-[6px] border px-1.5 text-left text-[11px] font-medium transition-[filter] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${hovered?.item.key === item.key ? 'brightness-[0.85] shadow-sm ring-1 ring-primary/30 dark:ring-white/20 z-20 relative' : 'hover:brightness-[0.90] dark:hover:brightness-110'} ${eventColor(item, today)}`}>
                {isCalendarDone(item.status) ? <CheckCircle2 size={11} className="shrink-0" /> : <Icon size={11} className="shrink-0" />}<span className="truncate">{item.title}</span>{unreadKeys.has(item.key) && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />}{item.due === day && <span className="ml-auto shrink-0 text-[9px] font-bold">{t('common.due')}</span>}
              </button>;
            }

            const prev = new Date(date); prev.setDate(prev.getDate() - 1);
            const next = new Date(date); next.setDate(next.getDate() + 1);
            const connectsLeft = occursOnCalendar(item, localDay(prev), today) && date.getDay() !== 1;
            const connectsRight = occursOnCalendar(item, localDay(next), today) && date.getDay() !== 0;

            const wClass = (connectsLeft && connectsRight) ? "w-[calc(100%+18px)]" : (connectsLeft || connectsRight) ? "w-[calc(100%+9px)]" : "w-full";
            const isHovered = hovered?.item.key === item.key;
            const baseMargin = `relative flex h-[26px] min-w-0 items-center gap-1 border-y text-left text-[11px] font-medium transition-[filter] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${isHovered ? 'z-[30] brightness-[0.85] shadow-sm shadow-black/5 ring-1 ring-primary/30 dark:ring-white/20' : 'z-[20] hover:brightness-[0.90] dark:hover:brightness-110'} ${eventColor(item, today)}`;
            const ml = connectsLeft ? "-ml-[9px] pl-[9px] rounded-l-none !border-l-transparent" : "rounded-l-[6px] border-l pl-1.5";
            const mr = connectsRight ? "pr-[9px] rounded-r-none !border-r-transparent" : "rounded-r-[6px] border-r pr-1.5";
            const isStartDay = localDay(date) === item.start;
            const showTitle = isStartDay;

            return <button key={item.key} type="button" onMouseEnter={event => showHover(item, event.currentTarget)} onMouseLeave={() => setHovered(null)} onFocus={event => showHover(item, event.currentTarget)} onBlur={() => setHovered(null)} onClick={() => onOpen(item)} className={`${baseMargin} ${wClass} ${ml} ${mr}`}>
              {showTitle && <>
                {isCalendarDone(item.status) ? <CheckCircle2 size={11} className="shrink-0" /> : <Icon size={11} className="shrink-0" />}
                <span className="truncate">{item.title}</span>
                {unreadKeys.has(item.key) && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />}
              </>}
            </button>;
          })}{hiddenCount > 0 && <button type="button" onClick={() => setExpandedDays(current => new Set([...current, day]))} className="px-1 text-[11px] font-medium text-gray-500 hover:text-primary">{t('profile.moreTasks', { count: hiddenCount })}</button>}{expandedDays.has(day) && actualItemCount > 3 && <button type="button" onClick={() => setExpandedDays(current => { const next = new Set(current); next.delete(day); return next; })} className="px-1 text-[11px] font-medium text-gray-500 hover:text-primary">{t('profile.collapse')}</button>}</div>
          <span className="relative z-10 calendar-compact-count w-full rounded-md py-1 text-center text-[10px] font-semibold text-primary dark:text-blue-300">{actualItemCount > 0 ? t('profile.tasksUnit', { count: actualItemCount }) : '—'}</span>
        </div>;
      })}</div>
    </>) : (
      <div className="flex flex-col border-y border-gray-100 bg-slate-50/30 dark:border-slate-800 dark:bg-slate-900/20">
        {days.filter(d => {
          const dayStr = localDay(d);
          return dayStr >= visibleStart && dayStr <= visibleEnd;
        }).map(date => {
          const day = localDay(date);
          const dayKeys = slotMap[day] || [];
          const itemsMap = new Map(filtered.map(i => [i.key, i]));
          const dayItems = Array.from(new Set(dayKeys.filter(Boolean))).map(k => itemsMap.get(k!)).filter(Boolean) as CalendarItem[];
          
          if (dayItems.length === 0) return null;
          
          const wDay = date.getDay() === 0 ? 6 : date.getDay() - 1;
          
          return (
            <div key={day} className={`flex flex-col sm:flex-row gap-4 border-b border-gray-100 dark:border-slate-800 p-4 sm:p-5 ${day === today ? 'bg-blue-50/40 dark:bg-slate-800/40' : ''}`}>
              <div className="w-28 shrink-0">
                <div className="text-sm font-bold text-gray-900 dark:!text-white">{date.getDate()} {lang === 'vi' ? `Th${date.getMonth() + 1}` : date.toLocaleString('en-US', { month: 'short' })}</div>
                <div className="text-xs font-semibold text-gray-500">{weekdayLabels[wDay]}</div>
              </div>
              <div className="flex-1 flex flex-wrap gap-4 p-1">
                {dayItems.map(item => {
                  let daysLeftLabel = null;
                  let daysLeftColor = '';
                  if (item.due) {
                    const diffTime = new Date(item.due).getTime() - new Date(today).getTime();
                    const daysLeft = Math.round(diffTime / (1000 * 3600 * 24));
                    if (isCalendarDone(item.status)) {
                      daysLeftLabel = t('profile.daysLeftDone');
                      daysLeftColor = 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300';
                    } else if (daysLeft < 0) {
                      daysLeftLabel = t('profile.daysLeftOverdue', { days: -daysLeft });
                      daysLeftColor = 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300';
                    } else if (daysLeft === 0) {
                      daysLeftLabel = t('profile.daysLeftToday');
                      daysLeftColor = 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300';
                    } else {
                      daysLeftLabel = t('profile.daysLeftRemaining', { days: daysLeft });
                      daysLeftColor = 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300';
                    }
                  }
                  
                  let statusClass = 'card-status-task';
                  let magneticColor = 'magnetic-blue';
                  if (isCalendarDone(item.status)) {
                    statusClass = 'card-status-done';
                    magneticColor = 'magnetic-emerald';
                  } else if (isCalendarOverdue(item, today)) {
                    statusClass = 'card-status-overdue';
                    magneticColor = 'magnetic-rose';
                  } else if (item.kind.includes('campaign')) {
                    statusClass = 'card-status-campaign';
                    magneticColor = 'magnetic-amber';
                  } else if (item.kind.includes('project')) {
                    statusClass = 'card-status-project';
                    magneticColor = 'magnetic-violet';
                  }
                  
                  const cardBg = statusClass;
                  const effectiveStatus = item.record?.workflow_status || item.status || 'active';
                  const stLabel = getStatusLabel(effectiveStatus, lang);
                  const stVisual = getStatusBadgeVisual(effectiveStatus);
                  
                  return (
                    <button 
                      key={`${day}-${item.key}`} 
                      onClick={() => onOpen(item)} 
                      className={`group relative flex w-full sm:w-[260px] flex-col justify-between gap-3 p-3.5 text-left rounded-2xl hover-magnetic-card cursor-pointer transition-all ${magneticColor} ${cardBg}`}
                    >
                      <div>
                        <div className="mb-2.5 grid grid-cols-[1fr_auto] items-center gap-2">
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">{calendarKindLabel[item.kind]}</span>
                            <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold border ${stVisual.badgeClass}`}>
                              <span>{stLabel}</span>
                            </span>
                          </div>
                          {daysLeftLabel && <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold shadow-sm ${daysLeftColor}`}>{daysLeftLabel}</span>}
                        </div>
                        <h4 className="font-bold text-gray-900 dark:!text-white line-clamp-2 text-sm leading-snug">{item.title}</h4>
                      </div>
                      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mt-2 border-t border-black/5 dark:border-white/5 pt-2.5">
                        <span className="font-medium flex items-center gap-1">⏱ {item.due ? formatCalendarDay(item.due) : '—'}</span>
                        <div className="flex items-center gap-1.5" title={ownerLabel(item)}>
                          <Avatar name={ownerLabel(item)} src={item.record.assignee?.avatar_url || item.record.lead?.avatar_url || item.record.creator?.avatar_url} className="h-4 w-4 text-[9px] shadow-sm ring-1 ring-white dark:ring-slate-800" />
                          <span className="font-semibold truncate max-w-[90px]">{ownerLabel(item)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {days.filter(d => {
          const dayStr = localDay(d);
          return dayStr >= visibleStart && dayStr <= visibleEnd;
        }).every(date => {
          const dayKeys = slotMap[localDay(date)] || [];
          const dayItems = dayKeys.filter(Boolean);
          return dayItems.length === 0;
        }) && (
          <div className="py-20 text-center text-sm font-medium text-gray-400">{t('profile.noTasksInRange')}</div>
        )}
      </div>
    )}

    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-3 text-[11px] text-gray-500 dark:border-slate-800 sm:px-5"><div className="flex flex-wrap items-center gap-3"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-400 dark:!bg-[#61baff]" />Task</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-violet-400 dark:!bg-[#6c2bff]" />Project</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400 dark:!bg-[#ffb500]" />Campaign</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400 dark:!bg-[#63f858]" />{t('common.completed')}</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-400 dark:!bg-[#ff324b]" />{t('profile.overdue')}</span></div><span role="status">{loading ? t('profile.syncing') : updatedAt ? t('profile.updatedAt', { time: updatedAt.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' }) }) : t('profile.notSynced')}</span></div>
    {hovered && createPortal(<div role="tooltip" style={{ left: hovered.left, top: hovered.top }} className="pointer-events-none fixed z-[180] w-72 rounded-xl border border-blue-100 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-800"><p className="line-clamp-2 text-sm font-bold text-gray-900 dark:!text-white">{hovered.item.title}</p><dl className="mt-2 space-y-1.5 text-xs"><div className="flex gap-2"><dt className="w-20 shrink-0 text-gray-400">{lang === 'en' ? 'Status' : 'Trạng thái'}</dt><dd className="font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5">{(() => { const effSt = hovered.item.record?.workflow_status || hovered.item.status; const vis = getStatusBadgeVisual(effSt); return (<span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold border ${vis.badgeClass}`}><span>{getStatusLabel(effSt, lang)}</span></span>); })()}</dd></div><div className="flex gap-2"><dt className="w-20 shrink-0 text-gray-400">{t('profile.belongsTo')}</dt><dd className="font-medium text-gray-700 dark:text-gray-200">{hovered.item.parentName ? `${calendarKindLabel[hovered.item.kind]} · ${hovered.item.parentName}` : calendarKindLabel[hovered.item.kind]}</dd></div><div className="flex gap-2"><dt className="w-20 shrink-0 text-gray-400">Deadline</dt><dd className="font-medium text-gray-700 dark:text-gray-200">{hovered.item.due ? formatCalendarDay(hovered.item.due) : t('profile.noDeadline')}</dd></div><div className="flex gap-2"><dt className="w-20 shrink-0 text-gray-400">PIC</dt><dd className="line-clamp-2 font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5"><Avatar name={ownerLabel(hovered.item)} src={hovered.item.record.assignee?.avatar_url || hovered.item.record.lead?.avatar_url || hovered.item.record.creator?.avatar_url} className="h-4 w-4 text-[9px]" />{ownerLabel(hovered.item)}</dd></div></dl></div>, document.body)}
  </section>;
}
