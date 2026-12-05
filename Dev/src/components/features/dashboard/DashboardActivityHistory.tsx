import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../../../services/supabase';
import { useAuthStore } from '../../../store/authStore';
import { useTranslation } from '../../../i18n/translations';
import { isAdmin, isGlobalManager, isDepartmentLeader } from '../../../lib/roleScope';
import { Avatar } from '../../common/Avatar';
import { formatNotificationTimestamp, NotificationDetailMeta } from '../notifications/notificationVisual';
import { useActivityContextLookup } from '../../../hooks/useActivityContextLookup';
import { formatActivityDetail, type FormattedActivityDetail } from '../../../lib/activityDetailFormatter';
import { entityLink } from '../../../lib/taskTracking';
import { FileText, CheckCircle2, PlusCircle, MessageSquare, Edit3, ArrowRight, Clock, Rows3 } from '../../common/icons';
import { useNavigate } from 'react-router-dom';

export type ActivityDensity = 'compact' | 'detailed';

export const ActivityDensityPill: React.FC<{
  density: ActivityDensity;
  onToggle: () => void;
  lang: string;
}> = ({ density, onToggle, lang }) => (
  <button
    type="button"
    onClick={onToggle}
    title={
      lang === 'en'
        ? density === 'compact'
          ? 'Switch to Detailed view'
          : 'Switch to Compact view'
        : density === 'compact'
          ? 'Chuyển sang chế độ Chi tiết'
          : 'Chuyển sang chế độ Thu gọn'
    }
    className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-semibold bg-slate-100/90 hover:bg-blue-50 text-slate-600 hover:text-[#002e6d] dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/70 transition-colors cursor-pointer"
  >
    <Rows3 size={12} />
    <span className="hw-action-label">
      {lang === 'en'
        ? density === 'compact'
          ? 'View: Compact'
          : 'View: Detailed'
        : density === 'compact'
          ? 'Hiển thị: Thu gọn'
          : 'Hiển thị: Chi tiết'}
    </span>
  </button>
);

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

interface DashboardActivityHistoryProps {
  users: Array<{
    id: number | string;
    name: string;
    email?: string;
    avatar_url?: string | null;
    role?: string | null;
    employment_level?: string | null;
    department_id?: string | null;
    departments?: { name?: string; id?: string } | null;
  }>;
  className?: string;
  embeddedInWidget?: boolean;
  density?: ActivityDensity;
  onToggleDensity?: () => void;
}

export const DashboardActivityHistory: React.FC<DashboardActivityHistoryProps> = ({
  users,
  className = '',
  embeddedInWidget = false,
  density: controlledDensity,
  onToggleDensity,
}) => {
  const { t, lang } = useTranslation();
  const profile = useAuthStore(state => state.profile);
  const scopeRevision = useAuthStore(state => state.scopeRevision);
  const navigate = useNavigate();
  const [localDensity, setLocalDensity] = useState<ActivityDensity>(() => {
    try {
      const saved = localStorage.getItem('kcoffee.activity_history.density');
      return saved === 'detailed' ? 'detailed' : 'compact';
    } catch {
      return 'compact';
    }
  });
  const density = controlledDensity ?? localDensity;
  const toggleDensity = onToggleDensity ?? (() => {
    setLocalDensity((prev) => {
      const next: ActivityDensity = prev === 'compact' ? 'detailed' : 'compact';
      try {
        localStorage.setItem('kcoffee.activity_history.density', next);
      } catch {
        // ignore
      }
      return next;
    });
  });
  const scopeKey = `${profile?.id ?? ''}:${profile?.role ?? ''}:${profile?.employment_level ?? ''}:${profile?.department_id ?? ''}:${profile?.is_active ?? ''}:${scopeRevision}`;
  const [logSnapshot, setLogSnapshot] = useState<{ scopeKey: string; items: ActivityItem[] }>({ scopeKey: '', items: [] });
  const logs = logSnapshot.scopeKey === scopeKey ? logSnapshot.items : [];
  const [loading, setLoading] = useState(true);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requestGeneration = useRef(0);
  const isFetching = useRef(false);
  const refreshPending = useRef(false);
  const mounted = useRef(false);
  const activeScopeKey = useRef(scopeKey);

  const fetchActivities = useCallback(async () => {
    if (isFetching.current) {
      refreshPending.current = true;
      return;
    }
    isFetching.current = true;
    const generation = requestGeneration.current;
    try {
      const { data, error } = await supabase
        .from('activity_log')
        .select('id, user_id, action, entity_type, entity_id, old_value, new_value, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(80);

      if (!error && data && generation === requestGeneration.current) {
        setLogSnapshot({ scopeKey: activeScopeKey.current, items: data as ActivityItem[] });
      }
    } catch (err) {
      if (generation === requestGeneration.current) {
        console.warn('Failed to load dashboard activities:', err);
      }
    } finally {
      isFetching.current = false;
      if (generation === requestGeneration.current) setLoading(false);
      if (refreshPending.current && mounted.current) {
        refreshPending.current = false;
        void fetchActivities();
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    activeScopeKey.current = scopeKey;
    requestGeneration.current += 1;
    setLoading(true);
    void fetchActivities();

    const channel = supabase
      .channel('dashboard-activity-history-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'activity_log' },
        () => {
          clearTimeout(refreshTimer.current);
          refreshTimer.current = setTimeout(() => void fetchActivities(), 350);
        }
      )
      .subscribe();

    return () => {
      mounted.current = false;
      requestGeneration.current += 1;
      refreshPending.current = false;
      clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [fetchActivities, scopeKey]);

  const userMap = useMemo(() => {
    const map = new Map<string, (typeof users)[0]>();
    users.forEach(u => {
      map.set(String(u.id), u);
    });
    return map;
  }, [users]);

  // Phân quyền theo chỉ thị của bro:
  // - Manager/Admin: Thấy hoạt động của tất cả các Leader.
  // - Leader: Thấy hoạt động của các Staff thuộc phòng ban của mình.
  // - Staff: Thấy hoạt động của các thành viên cùng phòng ban của mình.
  const filteredActivities = useMemo(() => {
    const isUserAdmin = isAdmin(profile);
    const isUserManager = isGlobalManager(profile);
    const isUserLeader = isDepartmentLeader(profile);
    const myDeptId = profile?.department_id ? String(profile.department_id) : null;

    return logs.filter(item => {
      const author = userMap.get(String(item.user_id));
      if (!author) return true; // Nếu log hệ thống không map được tác giả, giữ lại để không mất log

      const authorRole = (author.role || '').toLowerCase();
      const authorLevel = (author.employment_level || '').toLowerCase();
      const isAuthorLeader = authorRole === 'leader' || authorLevel === 'leader';
      const authorDeptId = author.department_id ? String(author.department_id) : null;

      if (isUserAdmin || isUserManager) {
        // Cấp bậc Manager thì thấy các hoạt động của Leader (và Admin)
        return isAuthorLeader || authorRole === 'admin' || authorLevel === 'manager';
      }

      if (isUserLeader) {
        // Cấp Leader thì thấy các hoạt động của Staff thuộc phòng ban của mình
        const isSameDept = myDeptId && authorDeptId && myDeptId === authorDeptId;
        const isStaff = !isAuthorLeader && authorRole !== 'admin';
        return isSameDept && isStaff;
      }

      // Cấp Staff: Thấy hoạt động của các thành viên cùng phòng ban của mình
      if (myDeptId && authorDeptId) {
        return myDeptId === authorDeptId;
      }
      return String(author.id) === String(profile?.id);
    });
  }, [logs, userMap, profile]);

  const lookupTargets = useMemo(
    () =>
      filteredActivities.slice(0, 20).map(item => ({
        entity_type: item.entity_type,
        entity_id: item.entity_id,
        parent_kind: item.metadata?.parent_kind,
        parent_id: item.metadata?.parent_id,
      })),
    [filteredActivities]
  );

  const lookups = useActivityContextLookup(lookupTargets, {
    enabled: filteredActivities.length > 0,
    extraUsers: users,
  });

  const visibleActivities = useMemo(() => {
    const list: Array<{ item: ActivityItem; detail: FormattedActivityDetail }> = [];
    for (const item of filteredActivities) {
      const detail = formatActivityDetail(item, lookups, lang);
      if (detail.isNoise) continue;
      list.push({ item, detail });
      if (list.length >= 15) break;
    }
    return list;
  }, [filteredActivities, lookups, lang]);

  const getActionBadge = (detail: FormattedActivityDetail) => {
    switch (detail.actionKey) {
      case 'done':
        return {
          icon: <CheckCircle2 size={10} className="text-emerald-500" />,
          text: detail.actionLabel,
          color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/90 dark:border-emerald-800/60',
        };
      case 'create':
        return {
          icon: <PlusCircle size={10} className="text-blue-500" />,
          text: detail.actionLabel,
          color: 'text-blue-600 dark:text-sky-400 bg-blue-50/90 dark:bg-blue-950/40 border-blue-200/90 dark:border-blue-800/60',
        };
      case 'deadline':
        return {
          icon: <Clock size={10} className="text-amber-500" />,
          text: detail.actionLabel,
          color: 'text-amber-600 dark:text-amber-400 bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-800/60',
        };
      case 'comment':
      case 'note':
        return {
          icon: <MessageSquare size={10} className="text-amber-500" />,
          text: detail.actionLabel,
          color: 'text-amber-600 dark:text-amber-400 bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-800/60',
        };
      case 'status':
        return {
          icon: <Edit3 size={10} className="text-sky-500" />,
          text: detail.actionLabel,
          color: 'text-sky-600 dark:text-sky-400 bg-sky-50/90 dark:bg-sky-950/40 border-sky-200/90 dark:border-sky-800/60',
        };
      default:
        return {
          icon: <Edit3 size={10} className="text-violet-500" />,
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

  const handleItemClick = (item: ActivityItem) => {
    const link = entityLink(item.entity_type, item.entity_id, item.metadata);
    if (link) {
      navigate(link);
    } else if (item.entity_type === 'project' || item.entity_type === 'campaign') {
      navigate('/projects');
    } else {
      navigate(`/tasks?task=${encodeURIComponent(item.entity_id)}`);
    }
  };

  const isCompact = density === 'compact';

  const content = (
    <>
      {!embeddedInWidget && (
        <div className="grid grid-flow-col justify-between items-center mb-1 gap-2">
          <div className="grid grid-cols-1 gap-0.5">
            <span className="block text-xs font-semibold tracking-[1.8px] uppercase text-gray-500 dark:text-gray-400">
              HISTORY
            </span>
            <h2 className="text-base font-bold text-gray-900 dark:text-white leading-tight">
              {t('dashboard.history')}
            </h2>
          </div>
          <div className="grid grid-flow-col auto-cols-max items-center gap-1.5">
            <ActivityDensityPill density={density} onToggle={toggleDensity} lang={lang} />
            <i className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid place-items-center py-6 text-xs text-gray-400 dark:text-slate-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-r-transparent mb-1" />
          <span>{t('common.loading')}</span>
        </div>
      ) : visibleActivities.length === 0 ? (
        <div className="grid grid-cols-1 place-items-center text-center py-5">
          <FileText size={22} className="text-[#b9c6d8] dark:text-slate-500 mb-1.5" />
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">{t('dashboard.noHistory')}</h3>
          <p className="text-xs mt-0.5 text-gray-500 dark:text-gray-400">
            {isAdmin(profile) || isGlobalManager(profile)
              ? (lang === 'en' ? 'No recent leader activities.' : 'Chưa có hoạt động nào từ các Leader.')
              : isDepartmentLeader(profile)
              ? (lang === 'en' ? 'No recent team activities.' : 'Chưa có hoạt động nào từ nhân viên trong phòng.')
              : t('dashboard.noHistoryDesc')}
          </p>
        </div>
      ) : (
        <div
          className={`overflow-y-auto grid grid-cols-1 gap-1.5 pr-0.5 custom-scrollbar ${
            embeddedInWidget
              ? 'h-full min-h-0 content-start'
              : 'max-h-[260px] [@media(min-height:980px)]:max-h-[380px]'
          }`}
        >
          {visibleActivities.map(({ item, detail }) => {
            const author = userMap.get(String(item.user_id));
            const badge = getActionBadge(detail);

            return (
              <div
                key={item.id}
                onClick={() => handleItemClick(item)}
                className={`w-full text-left rounded-[8px] border border-gray-100 dark:border-slate-800/90 bg-white/70 dark:bg-[#0a192f]/70 hover:bg-slate-50 dark:hover:bg-[#0f1e36] transition-all cursor-pointer grid grid-cols-[auto_1fr] items-start gap-2 shadow-2xs group ${
                  isCompact ? 'px-2.5 py-1.5' : 'p-2'
                }`}
              >
                <div className="pt-0.5 shrink-0">
                  <Avatar
                    name={author?.name || 'User'}
                    src={author?.avatar_url || undefined}
                    className={`${isCompact ? 'w-5 h-5 text-[8px]' : 'w-6 h-6 text-[9px]'} rounded-full font-bold`}
                  />
                </div>
                <div className="min-w-0 grid grid-cols-1 gap-0.5">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
                    <span className="text-xs font-bold text-gray-900 dark:text-white truncate min-w-0">
                      {author?.name || 'Thành viên'}
                    </span>
                    <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
                      {!isCompact && (
                        <span className={`px-1.5 py-px rounded-[4px] text-[9px] font-bold border ${getEntityToneClass(detail.entityTone)}`}>
                          {detail.entityKindLabel}
                        </span>
                      )}
                      <span className={`px-1.5 py-px rounded-[4px] text-[9px] font-semibold border grid grid-flow-col auto-cols-max items-center gap-1 ${badge.color}`}>
                        {badge.icon}
                        <span>{badge.text}</span>
                      </span>
                    </div>
                  </div>
                  <p
                    className={`text-[11.5px] text-gray-800 dark:text-slate-100 font-semibold leading-snug ${
                      isCompact ? 'truncate' : 'line-clamp-2'
                    }`}
                  >
                    {detail.entityTitle}
                  </p>
                  {!isCompact && <NotificationDetailMeta detail={detail} />}
                  <div className="grid grid-flow-col auto-cols-max justify-between items-center text-[10px] text-gray-400 dark:text-slate-500 mt-0.5">
                    <time>{formatNotificationTimestamp(item.created_at, lang)}</time>
                    {!isCompact && (
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity text-primary dark:text-sky-400 font-semibold grid grid-flow-col auto-cols-max items-center gap-0.5">
                        <span>{lang === 'en' ? 'View' : 'Xem'}</span>
                        <ArrowRight size={10} />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  if (embeddedInWidget) {
    return (
      <div className={`grid grid-rows-[minmax(0,1fr)] h-full min-h-0 ${className}`}>
        {content}
      </div>
    );
  }

  return (
    <section className={`card-hub px-4 pt-4 pb-3 grid grid-cols-1 gap-2 ${className}`}>
      {content}
    </section>
  );
};
