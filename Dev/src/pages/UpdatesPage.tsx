import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabase';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import { useWorkspaceDirectory } from '../hooks/useWorkspaceData';
import { useSidebarTrackingData } from '../hooks/useSidebarTrackingData';
import { useActivityContextLookup } from '../hooks/useActivityContextLookup';
import { formatActivityDetail, type FormattedActivityDetail } from '../lib/activityDetailFormatter';
import { entityLink } from '../lib/taskTracking';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../lib/roleScope';
import { Avatar } from '../components/common/Avatar';
import { formatNotificationTimestamp, NotificationDetailMeta } from '../components/features/notifications/notificationVisual';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Edit3,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Rows3,
} from '../components/common/icons';

type UpdatesFilter = 'all' | 'tracks' | 'tasks' | 'system';
type UpdatesDensity = 'compact' | 'detailed';

interface ActivityItem {
  id: string;
  user_id: number;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value?: Record<string, any> | null;
  new_value?: Record<string, any> | null;
  metadata?: Record<string, any> | null;
  created_at: string;
}

export const UpdatesPage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const scopeRevision = useAuthStore((s) => s.scopeRevision);
  const { lang } = useTranslation();
  const isEn = lang === 'en';

  const directory = useWorkspaceDirectory();
  const users = directory.data?.users || [];
  const { enrichedTracks, enrichedTasks } = useSidebarTrackingData();

  const [filter, setFilter] = useState<UpdatesFilter>('all');
  const [density, setDensity] = useState<UpdatesDensity>('detailed');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logs, setLogs] = useState<ActivityItem[]>([]);

  const scopeKey = `${profile?.id ?? ''}:${profile?.role ?? ''}:${profile?.employment_level ?? ''}:${profile?.department_id ?? ''}:${profile?.is_active ?? ''}:${scopeRevision}`;
  const generationRef = useRef(0);

  const fetchUpdates = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    const gen = ++generationRef.current;
    try {
      const { data, error } = await supabase
        .from('activity_log')
        .select('id, user_id, action, entity_type, entity_id, old_value, new_value, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(120);

      if (!error && data && gen === generationRef.current) {
        setLogs(data as ActivityItem[]);
      }
    } catch (err) {
      if (gen === generationRef.current) {
        console.warn('Failed to load updates:', err);
      }
    } finally {
      if (gen === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    generationRef.current += 1;
    setLoading(true);
    void fetchUpdates();

    const channel = supabase
      .channel(`updates-feed-${scopeKey}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'activity_log' },
        () => {
          void fetchUpdates();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [scopeKey, fetchUpdates]);

  const userMap = useMemo(() => {
    const map = new Map<string, (typeof users)[number]>();
    users.forEach((u) => map.set(String(u.id), u));
    return map;
  }, [users]);

  const visibleEntityIds = useMemo(() => {
    const ids = new Set<string>();
    enrichedTracks.forEach((tr) => {
      ids.add(String(tr.track.id));
      if (tr.track.entity_id != null) ids.add(String(tr.track.entity_id));
    });
    enrichedTasks.forEach((t) => {
      ids.add(String(t.id));
    });
    return ids;
  }, [enrichedTracks, enrichedTasks]);

  const scopedLogs = useMemo(() => {
    const isAdminOrGlobal = isAdmin(profile) || isGlobalManager(profile);
    const isUserLeader = isDepartmentLeader(profile);
    const myDeptId = profile?.department_id;

    return logs.filter((item) => {
      if (isAdminOrGlobal) return true;
      if (String(item.user_id) === String(profile?.id)) return true;
      if (visibleEntityIds.has(String(item.entity_id))) return true;
      const parentId = item.metadata?.parent_id;
      if (parentId != null && visibleEntityIds.has(String(parentId))) return true;

      if (isUserLeader) {
        const author = userMap.get(String(item.user_id));
        if (!author) return false;
        const isSameDept = Boolean(myDeptId && author.department_id && myDeptId === author.department_id);
        const isAuthorGlobal = isAdmin(author as any) || isGlobalManager(author as any);
        return isSameDept && !isAuthorGlobal;
      }

      return false;
    });
  }, [logs, userMap, profile, visibleEntityIds]);

  const lookupTargets = useMemo(
    () =>
      scopedLogs.slice(0, 60).map((item) => ({
        entity_type: item.entity_type,
        entity_id: item.entity_id,
        parent_kind: typeof item.metadata?.parent_kind === 'string' ? item.metadata.parent_kind : undefined,
        parent_id: typeof item.metadata?.parent_id === 'string' ? item.metadata.parent_id : undefined,
      })),
    [scopedLogs]
  );

  const lookups = useActivityContextLookup(lookupTargets, {
    enabled: scopedLogs.length > 0,
    extraUsers: users,
  });

  const formattedEntries = useMemo(() => {
    const out: Array<{ item: ActivityItem; detail: FormattedActivityDetail }> = [];
    for (const item of scopedLogs) {
      const detail = formatActivityDetail(item, lookups, lang);
      if (detail.isNoise) continue;
      const et = (item.entity_type || '').toLowerCase();
      if (filter === 'tracks' && et !== 'project' && et !== 'campaign') continue;
      if (filter === 'tasks' && et !== 'task' && et !== 'subtask') continue;
      if (filter === 'system' && (et === 'project' || et === 'campaign' || et === 'task' || et === 'subtask')) continue;
      out.push({ item, detail });
    }
    return out;
  }, [scopedLogs, lookups, lang, filter]);

  const filterSurfaceRef = useRef<HTMLDivElement>(null);
  const [filterPill, setFilterPill] = useState<{ x: number; width: number; height: number; visible: boolean }>({
    x: 0,
    width: 0,
    height: 0,
    visible: false,
  });

  useEffect(() => {
    const surface = filterSurfaceRef.current;
    if (!surface) return;
    const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    setFilterPill({
      x: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [filter, lang]);

  const filterOptions: Array<{ key: UpdatesFilter; label: string }> = [
    { key: 'all', label: isEn ? 'All' : 'Tất cả' },
    { key: 'tracks', label: isEn ? 'Projects / Campaigns' : 'Dự án / Chiến dịch' },
    { key: 'tasks', label: isEn ? 'Tasks' : 'Công việc' },
    { key: 'system', label: isEn ? 'System' : 'Hệ thống' },
  ];

  const getActionBadge = (detail: FormattedActivityDetail) => {
    switch (detail.actionKey) {
      case 'done':
        return {
          icon: <CheckCircle2 size={11} className="text-emerald-500" />,
          text: detail.actionLabel,
          color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/90 dark:border-emerald-800/60',
        };
      case 'create':
        return {
          icon: <PlusCircle size={11} className="text-blue-500" />,
          text: detail.actionLabel,
          color: 'text-blue-600 dark:text-sky-400 bg-blue-50/90 dark:bg-blue-950/40 border-blue-200/90 dark:border-blue-800/60',
        };
      case 'deadline':
        return {
          icon: <Clock size={11} className="text-amber-500" />,
          text: detail.actionLabel,
          color: 'text-amber-600 dark:text-amber-400 bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-800/60',
        };
      case 'comment':
      case 'note':
        return {
          icon: <MessageSquare size={11} className="text-amber-500" />,
          text: detail.actionLabel,
          color: 'text-amber-600 dark:text-amber-400 bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-800/60',
        };
      case 'status':
        return {
          icon: <Edit3 size={11} className="text-sky-500" />,
          text: detail.actionLabel,
          color: 'text-sky-600 dark:text-sky-400 bg-sky-50/90 dark:bg-sky-950/40 border-sky-200/90 dark:border-sky-800/60',
        };
      default:
        return {
          icon: <Edit3 size={11} className="text-violet-500" />,
          text: detail.actionLabel,
          color: 'text-violet-600 dark:text-violet-400 bg-violet-50/90 dark:bg-violet-950/40 border-violet-200/90 dark:border-violet-800/60',
        };
    }
  };

  const getEntityToneClass = (tone: FormattedActivityDetail['entityTone']) => {
    switch (tone) {
      case 'project':
        return 'bg-violet-50/90 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/60';
      case 'campaign':
        return 'bg-amber-50/90 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60';
      case 'task':
        return 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60';
      default:
        return 'bg-slate-100/90 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70';
    }
  };

  const handleOpenItem = (item: ActivityItem) => {
    const href = entityLink(item.entity_type, item.entity_id, item.metadata);
    if (href) {
      navigate(href);
    } else if (item.entity_type === 'project' || item.entity_type === 'campaign') {
      navigate('/projects');
    } else if (item.entity_id) {
      navigate(`/tasks?task=${encodeURIComponent(item.entity_id)}`);
    }
  };

  return (
    <div className="w-full space-y-4 pb-12">
      {/* Row 1: Title + Sliding Pill Filter (0px flush left) */}
      <div className="grid grid-cols-1 gap-2.5 pb-3 border-b border-slate-200/70 dark:border-slate-800/80">
        <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] items-center gap-3 min-h-[36px]">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-none">
            {isEn ? 'Notification' : 'Thông báo'}
          </h1>

          <div
            ref={filterSurfaceRef}
            className="relative inline-grid grid-flow-col auto-cols-max items-center gap-1 p-1 rounded-[10px] bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 justify-self-start max-w-full overflow-x-auto [scrollbar-width:none]"
          >
            <div
              aria-hidden="true"
              className="sb-sliding-active-pill"
              style={{
                transform: `translate3d(${filterPill.x}px, 0, 0)`,
                width: `${filterPill.width}px`,
                height: `${filterPill.height}px`,
                opacity: filterPill.visible ? 1 : 0,
                top: '4px',
                left: '0px',
              }}
            />
            {filterOptions.map((opt) => {
              const active = opt.key === filter;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  onClick={() => setFilter(opt.key)}
                  className={`relative z-10 px-3 py-1 rounded-[7px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'text-[#002e6d] dark:text-[#85df7d]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2 Toolbar: Flush Left */}
        <div className="grid grid-flow-col auto-cols-max items-center gap-2 justify-self-start max-w-full overflow-x-auto [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => setDensity((prev) => (prev === 'compact' ? 'detailed' : 'compact'))}
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
          >
            <Rows3 size={13} />
            <span>
              {isEn ? 'View: ' : 'Hiển thị: '}
              {density === 'compact' ? (isEn ? 'Compact' : 'Thu gọn') : isEn ? 'Detailed' : 'Chi tiết'}
            </span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchUpdates(true)}
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>{isEn ? 'Refresh' : 'Làm mới'}</span>
          </button>

          <span className="text-[11px] text-slate-400 dark:text-slate-500 pl-1 whitespace-nowrap">
            {isEn
              ? 'Chronological updates · Flows downward'
              : 'Cập nhật theo thời gian · Tự động trôi xuống dưới'}
          </span>
        </div>
      </div>

      {/* Timeline List (card-hub, 0 backdrop-filter, 100% CSS Grid) */}
      <section className="metal-fullbleed-list card-hub rounded-[14px] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            {isEn ? 'Loading updates...' : 'Đang tải nhật ký cập nhật...'}
          </div>
        ) : formattedEntries.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            {isEn ? 'No updates recorded in this view.' : 'Chưa có cập nhật nào trong mục này.'}
          </div>
        ) : (
          formattedEntries.map(({ item, detail }) => {
            const actor = userMap.get(String(item.user_id));
            const actorName = actor?.name || (isEn ? 'System' : 'Hệ thống');
            const badge = getActionBadge(detail);
            const toneCls = getEntityToneClass(detail.entityTone);
            const isCompact = density === 'compact';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenItem(item)}
                className={`w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-4 ${
                  isCompact ? 'py-2.5' : 'py-3.5'
                } hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer`}
              >
                <Avatar
                  name={actorName}
                  src={actor?.avatar_url || undefined}
                  className="w-8 h-8 rounded-full font-bold text-xs mt-0.5 shrink-0"
                />

                <div className="min-w-0 grid gap-1">
                  <div className="grid grid-flow-col auto-cols-max items-center gap-2 max-w-full overflow-hidden">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {actorName}
                    </span>
                    <span
                      className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-bold border ${badge.color}`}
                    >
                      {badge.icon}
                      <span>{badge.text}</span>
                    </span>
                    {detail.entityKindLabel && (
                      <span
                        className={`inline-grid grid-flow-col auto-cols-max items-center px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold border ${toneCls}`}
                      >
                        {detail.entityKindLabel}
                      </span>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {detail.entityTitle}
                  </p>

                  {!isCompact && detail.summaryText && (
                    <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                      {detail.summaryText}
                    </p>
                  )}

                  {!isCompact && (
                    <NotificationDetailMeta
                      detail={{
                        parentLabel: detail.parentLabel,
                        chips: detail.chips,
                        excerpt: detail.excerpt,
                      }}
                    />
                  )}
                </div>

                <div className="grid justify-items-end gap-1 shrink-0">
                  <time
                    dateTime={item.created_at}
                    className="text-[10.5px] text-slate-400 dark:text-slate-500 whitespace-nowrap"
                  >
                    {formatNotificationTimestamp(item.created_at, lang)}
                  </time>
                  <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[10.5px] font-semibold text-[#002e6d] dark:text-sky-400">
                    <span>{isEn ? 'Open' : 'Mở'}</span>
                    <ArrowRight size={11} />
                  </span>
                </div>
              </button>
            );
          })
        )}
      </section>
    </div>
  );
};
