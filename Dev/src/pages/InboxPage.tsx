import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuthStore } from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import { useNotificationCenter } from '../hooks/useNotificationCenter';
import { useActivityContextLookup } from '../hooks/useActivityContextLookup';
import { useSidebarTrackingData } from '../hooks/useSidebarTrackingData';
import { useTasks } from '../hooks/useTasks';
import { useBorrowRequests } from '../hooks/useBorrowRequests';
import { canViewTeamManagement, isAssetApprover } from '../lib/roleScope';
import { formatNotificationDetail } from '../lib/activityDetailFormatter';
import { entityLink } from '../lib/taskTracking';
import { markNotificationsRead, type NotificationItem } from '../store/notificationStore';
import {
  NotificationIcon,
  NotificationDetailMeta,
  TONES,
  toneOf,
  toneStyle,
  PicText,
  formatNotificationTimestamp,
} from '../components/features/notifications/notificationVisual';
import {
  Archive,
  ArrowUpDown,
  AtSign,
  Bookmark,
  Check,
  CheckCircle2,
  CheckSquare,
  FolderKanban,
  History,
  ListFilter,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  RotateCcw,
  Rows3,
  Search,
  X,
} from '../components/common/icons';

type InboxTab = 'needs_action' | 'pinned' | 'mentions' | 'archived';
type InboxFilter = 'all' | 'tasks';
type InboxOrder = 'newest' | 'oldest';
type InboxDensity = 'detail' | 'compact';

type InboxCategory = 'mention' | 'assigned' | 'approval' | 'unassigned';

interface UnifiedInboxItem {
  id: string;
  kind: 'notification' | 'borrow' | 'task';
  category: InboxCategory;
  createdAt: string;
  notification?: NotificationItem;
  borrowTitle?: string;
  borrowRequester?: string;
  borrowPurpose?: string | null;
  borrowHref?: string;
  taskTitle?: string;
  taskSubtitle?: string;
  taskHref?: string;
  taskSourceKind?: 'project' | 'campaign' | 'task' | 'chat';
}

function readIdSet(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export const InboxPage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const { lang } = useTranslation();
  const isEn = lang === 'en';

  const { items: notifications, unread, history = [] } = useNotificationCenter();
  const { enrichedTasks } = useSidebarTrackingData();
  const { tasks } = useTasks();
  const canApproveAssets = isAssetApprover(profile);
  const canManageTeam = canViewTeamManagement(profile);
  const { requests: borrowRequests } = useBorrowRequests();

  const [tab, setTab] = useState<InboxTab>('needs_action');
  const [filterMode, setFilterMode] = useState<InboxFilter>('all');
  const [order, setOrder] = useState<InboxOrder>('newest');
  const [density, setDensity] = useState<InboxDensity>('detail');
  const [markingAll, setMarkingAll] = useState(false);
  const [mobileSection, setMobileSection] = useState<'inbox' | 'notifications'>('inbox');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileSearchQuery, setMobileSearchQuery] = useState('');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const [mobileFilterPos, setMobileFilterPos] = useState<{ top: number; right: number }>({ top: 100, right: 12 });
  const [mobileRowMenuId, setMobileRowMenuId] = useState<string | null>(null);
  const [mobileRowMenuPos, setMobileRowMenuPos] = useState<{ top: number; right: number }>({ top: 120, right: 12 });

  const computeAnchoredPos = (el: HTMLElement | null) => {
    if (typeof window === 'undefined' || !el) return { top: 100, right: 12 };
    const r = el.getBoundingClientRect();
    const top = Math.min(Math.max(12, r.bottom + 6), Math.max(12, window.innerHeight - 240));
    const right = Math.max(12, window.innerWidth - r.right);
    return { top, right };
  };

  useEffect(() => {
    if (!mobileFilterOpen && !mobileRowMenuId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileFilterOpen(false);
        setMobileRowMenuId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileFilterOpen, mobileRowMenuId]);

  const savedKey = `kcoffee.inbox.saved.${profile?.id || 'anon'}`;
  const archivedKey = `kcoffee.inbox.archived.${profile?.id || 'anon'}`;
  const [savedIds, setSavedIds] = useState<string[]>(() => readIdSet(savedKey));
  const [archivedIds, setArchivedIds] = useState<string[]>(() => readIdSet(archivedKey));

  useEffect(() => {
    try {
      localStorage.setItem(savedKey, JSON.stringify(savedIds));
    } catch {
      // ignore
    }
  }, [savedKey, savedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(archivedKey, JSON.stringify(archivedIds));
    } catch {
      // ignore
    }
  }, [archivedKey, archivedIds]);

  const toggleSaved = (id: string) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleArchived = (id: string) => {
    setArchivedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const notifLookupTargets = useMemo(
    () =>
      notifications.slice(0, 30).map((n: NotificationItem) => ({
        entity_type: n.entity_type,
        entity_id: n.entity_id,
        parent_kind: typeof n.metadata?.parent_kind === 'string' ? n.metadata.parent_kind : undefined,
        parent_id: typeof n.metadata?.parent_id === 'string' ? n.metadata.parent_id : undefined,
      })),
    [notifications]
  );

  const notifLookups = useActivityContextLookup(notifLookupTargets, {
    enabled: notifications.length > 0,
    includeActivityLogs: true,
  });

  const unifiedItems = useMemo<UnifiedInboxItem[]>(() => {
    const items: UnifiedInboxItem[] = [];
    const seenTaskIds = new Set<string>();
    const uid = profile?.id ? String(profile.id) : '';

    // 1. Yêu cầu phê duyệt (Borrow requests)
    if (canApproveAssets) {
      borrowRequests
        .filter((req) => req.approval_status === 'pending')
        .forEach((req) => {
          items.push({
            id: `borrow:${req.id}`,
            kind: 'borrow',
            category: 'approval',
            createdAt: req.requested_at || '',
            borrowTitle: req.asset?.name || (isEn ? 'Asset Borrow Request' : 'Yêu cầu mượn thiết bị'),
            borrowRequester: req.requester?.name || (isEn ? 'Member' : 'Nhân sự'),
            borrowPurpose: req.purpose,
            borrowHref: '/borrow-requests',
          });
        });
    }

    // 2. @Mention từ enrichedTasks (chưa xử lý)
    enrichedTasks
      .filter((et) => et.hasUnreadMention || et.mentionCount > 0)
      .forEach((et) => {
        const tid = String(et.id);
        seenTaskIds.add(`mention:${tid}`);
        const tKind = tid.startsWith('ps-') || (et.task as any).project_id || (et.task as any).project
          ? 'project'
          : tid.startsWith('cs-') || (et.task as any).campaign_id || (et.task as any).campaign
            ? 'campaign'
            : 'task';
        items.push({
          id: `task-mention:${tid}`,
          kind: 'task',
          category: 'mention',
          createdAt: et.task.updated_at || et.task.created_at || '',
          taskTitle: et.title,
          taskSubtitle: isEn
            ? `You were mentioned (@mention) · ${et.contextLabel}`
            : `Bạn được nhắc đến (@mention) · ${et.contextLabel}`,
          taskHref: et.href,
          taskSourceKind: tKind,
        });
      });

    // 3. Task cần phê duyệt (pending-approval, in_qa, review) trong phạm vi Leader/Manager
    // + Task mới được giao cho mình
    // + Ticket / Brief chưa có người nhận (!assignee_id)
    tasks.forEach((t) => {
      if (t.status === 'done') return;
      const tid = String(t.id);
      const status = (t.status || '').toLowerCase();
      const contextName = t.project?.name || t.campaign?.name || (isEn ? 'Standalone task' : 'Công việc lẻ');
      const taskSourceKind: 'project' | 'campaign' | 'task' =
        tid.startsWith('ps-') || (t as any).project_id || t.project
          ? 'project'
          : tid.startsWith('cs-') || (t as any).campaign_id || t.campaign
            ? 'campaign'
            : 'task';
      const dueStr = t.due_date ? formatNotificationTimestamp(t.due_date, lang).split(' ').pop() : '';

      if (canManageTeam && (status === 'pending-approval' || status === 'in_qa' || status === 'review')) {
        items.push({
          id: `task-approval:${tid}`,
          kind: 'task',
          category: 'approval',
          createdAt: t.updated_at || t.created_at || '',
          taskTitle: t.title,
          taskSubtitle: isEn
            ? `Pending approval in ${contextName}${t.assignee?.name ? ` · PIC: ${t.assignee.name}` : ''}${dueStr ? ` · Due ${dueStr}` : ''}`
            : `Đang chờ duyệt trong ${contextName}${t.assignee?.name ? ` · PIC: ${t.assignee.name}` : ''}${dueStr ? ` · Hạn ${dueStr}` : ''}`,
          taskHref: `/tasks?task=${encodeURIComponent(tid)}`,
          taskSourceKind,
        });
        return;
      }

      if (!t.assignee_id) {
        items.push({
          id: `task-unassigned:${tid}`,
          kind: 'task',
          category: 'unassigned',
          createdAt: t.updated_at || t.created_at || '',
          taskTitle: t.title,
          taskSubtitle: isEn
            ? `Unassigned task in ${contextName}${dueStr ? ` · Due ${dueStr}` : ''} — needs an owner`
            : `Chưa có người phụ trách trong ${contextName}${dueStr ? ` · Hạn ${dueStr}` : ''} — cần giao PIC`,
          taskHref: `/tasks?task=${encodeURIComponent(tid)}`,
          taskSourceKind,
        });
        return;
      }

      if (uid && String(t.assignee_id) === uid) {
        items.push({
          id: `task-assigned:${tid}`,
          kind: 'task',
          category: 'assigned',
          createdAt: t.updated_at || t.created_at || '',
          taskTitle: t.title,
          taskSubtitle: isEn
            ? `Assigned to you in ${contextName}${dueStr ? ` · Due ${dueStr}` : ''}`
            : `Được giao cho bạn trong ${contextName}${dueStr ? ` · Hạn ${dueStr}` : ''}`,
          taskHref: `/tasks?task=${encodeURIComponent(tid)}`,
          taskSourceKind,
        });
      }
    });

    // 4. Notifications (gắn tag @Mention hoặc Task mới được giao)
    notifications.forEach((n) => {
      const isMention =
        n.message.includes('@') ||
        Boolean(n.metadata && JSON.stringify(n.metadata).toLowerCase().includes('mention'));
      if (isMention && n.entity_id && seenTaskIds.has(`mention:${n.entity_id}`)) {
        return;
      }
      items.push({
        id: n.id,
        kind: 'notification',
        category: isMention ? 'mention' : 'assigned',
        createdAt: n.created_at,
        notification: n,
      });
    });

    return items;
  }, [canApproveAssets, canManageTeam, borrowRequests, enrichedTasks, tasks, notifications, profile?.id, isEn]);

  const needsActionCount = useMemo(
    () => unifiedItems.filter((item) => !archivedIds.includes(item.id)).length,
    [unifiedItems, archivedIds]
  );

  const filteredList = useMemo(() => {
    let list = unifiedItems.filter((entry) => {
      const isArchived = archivedIds.includes(entry.id);
      const isSaved = savedIds.includes(entry.id);
      if (tab === 'archived') return isArchived;
      if (isArchived) return false;
      if (tab === 'pinned') return isSaved;
      if (tab === 'mentions') {
        return entry.category === 'mention';
      }
      return true;
    });

    if (filterMode === 'tasks') {
      list = list.filter(
        (entry) =>
          entry.kind === 'notification' &&
          Boolean(entry.notification?.entity_type === 'task' || entry.notification?.entity_id)
      );
    }

    const query = mobileSearchQuery.trim().toLowerCase();
    if (query) {
      list = list.filter((entry) => {
        if (entry.kind === 'borrow') {
          return [entry.borrowTitle, entry.borrowRequester, entry.borrowPurpose]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(query);
        }
        if (entry.kind === 'task') {
          return [entry.taskTitle, entry.taskSubtitle]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(query);
        }
        if (entry.notification) {
          const detail = formatNotificationDetail(entry.notification, notifLookups, lang);
          return [
            entry.notification.message,
            detail.smartTitle,
            detail.parentLabel,
            detail.excerpt,
            detail.taskRef,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(query);
        }
        return false;
      });
    }

    list = [...list].sort((a, b) => {
      const aPinned = savedIds.includes(a.id) ? 1 : 0;
      const bPinned = savedIds.includes(b.id) ? 1 : 0;
      if (tab === 'needs_action' && aPinned !== bPinned) {
        return bPinned - aPinned;
      }
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return order === 'oldest' ? timeA - timeB : timeB - timeA;
    });

    return list;
  }, [unifiedItems, archivedIds, savedIds, tab, filterMode, order, mobileSearchQuery, notifLookups, lang]);

  const mobileNotificationsSource = notifications.length > 0 ? notifications : history.slice(0, 30);
  const mobileNotificationsList = useMemo(() => {
    const query = mobileSearchQuery.trim().toLowerCase();
    if (!query) return mobileNotificationsSource;
    return mobileNotificationsSource.filter((n) => {
      const detail = formatNotificationDetail(n, notifLookups, lang);
      return [n.message, detail.smartTitle, detail.parentLabel, detail.excerpt, detail.taskRef]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [mobileNotificationsSource, mobileSearchQuery, notifLookups, lang]);

  const recentTaskUpdates = useMemo(() => {
    return enrichedTasks
      .filter((t) => t.hasUnreadMention || t.hasUnreadComment || t.commentCount > 0 || t.mentionCount > 0)
      .slice(0, 6);
  }, [enrichedTasks]);

  const tabSurfaceRef = useRef<HTMLDivElement>(null);
  const [tabPill, setTabPill] = useState<{ x: number; width: number; height: number; visible: boolean }>({
    x: 0,
    width: 0,
    height: 0,
    visible: false,
  });

  useEffect(() => {
    const surface = tabSurfaceRef.current;
    if (!surface) return;
    const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    setTabPill({
      x: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [tab, lang]);

  const mobileSectionSurfaceRef = useRef<HTMLDivElement>(null);
  const [mobileSectionPill, setMobileSectionPill] = useState<{ x: number; width: number; height: number; visible: boolean }>({
    x: 0,
    width: 0,
    height: 0,
    visible: false,
  });

  useEffect(() => {
    const surface = mobileSectionSurfaceRef.current;
    if (!surface || mobileSearchOpen) return;
    const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;
    setMobileSectionPill({
      x: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [mobileSection, mobileSearchOpen, needsActionCount, unread, lang]);

  const tabOptions: Array<{ key: InboxTab; label: string }> = [
    { key: 'needs_action', label: isEn ? 'Needs Action' : 'Cần xử lý' },
    { key: 'pinned', label: isEn ? 'Pinned' : 'Đã ghim' },
    { key: 'mentions', label: isEn ? '@Mentions' : '@Nhắc tôi' },
    { key: 'archived', label: isEn ? 'Archived' : 'Đã xử lý (Lưu trữ)' },
  ];

  const handleOpenNotification = async (notification: NotificationItem) => {
    void markNotificationsRead([notification.id]).catch(() =>
      toast.error(isEn ? 'Could not sync read status.' : 'Chưa đồng bộ trạng thái đã đọc.')
    );
    const href = entityLink(
      notification.entity_type,
      notification.entity_id,
      notification.metadata
    );
    if (href) navigate(href);
  };

  const handleMarkAllRead = async () => {
    if (markingAll || !unread) return;
    setMarkingAll(true);
    try {
      await markNotificationsRead();
    } catch {
      toast.error(isEn ? 'Could not mark all as read.' : 'Chưa đánh dấu đã đọc được.');
    } finally {
      setMarkingAll(false);
    }
  };

  const renderCategoryBadge = (category: InboxCategory) => {
    switch (category) {
      case 'mention':
        return (
          <span className="inline-grid place-items-center w-fit max-w-full justify-self-start whitespace-nowrap shrink-0 rounded-full px-2 py-px text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/50">
            @Mention
          </span>
        );
      case 'approval':
        return (
          <span className="inline-grid place-items-center w-fit max-w-full justify-self-start whitespace-nowrap shrink-0 rounded-full px-2 py-px text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50">
            {isEn ? 'Approval Request' : 'Yêu cầu phê duyệt'}
          </span>
        );
      case 'unassigned':
        return (
          <span className="inline-grid place-items-center w-fit max-w-full justify-self-start whitespace-nowrap shrink-0 rounded-full px-2 py-px text-[10px] font-bold bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/50">
            {isEn ? 'Unassigned' : 'Chưa có người nhận'}
          </span>
        );
      default:
        return (
          <span className="inline-grid place-items-center w-fit max-w-full justify-self-start whitespace-nowrap shrink-0 rounded-full px-2 py-px text-[10px] font-bold bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/50">
            {isEn ? 'Assigned Task' : 'Task mới được giao'}
          </span>
        );
    }
  };

  return (
    <div className="w-full space-y-4 pb-12">
      {/* Header + 4 Sliding Pill Tabs + Row 2 Toolbar Flush Left */}
      <div className="grid grid-cols-1 gap-2.5 pb-3 border-b border-slate-200/70 dark:border-slate-800/80">
        <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] items-center gap-3 min-h-[36px]">
          <div className="hidden xl:grid grid-flow-col auto-cols-max items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-none">
              Inbox
            </h1>
            {needsActionCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300/70 dark:border-rose-500/40 leading-tight tabular-nums">
                {needsActionCount}
              </span>
            )}
          </div>

          {/* Mobile Header: 2 section buttons (Inbox / Thông báo) + Filter & Search trần */}
          <div className="grid xl:hidden grid-cols-[minmax(0,1fr)_auto] items-center gap-2 w-full">
            {!mobileSearchOpen ? (
              <>
                <div
                  ref={mobileSectionSurfaceRef}
                  className="relative inline-grid grid-flow-col auto-cols-max items-center gap-1 justify-self-start"
                >
                  <div
                    aria-hidden="true"
                    className="sb-sliding-active-pill"
                    style={{
                      transform: `translate3d(${mobileSectionPill.x}px, 0, 0)`,
                      width: `${mobileSectionPill.width}px`,
                      height: `${mobileSectionPill.height}px`,
                      opacity: mobileSectionPill.visible ? 1 : 0,
                      top: '0px',
                      left: '0px',
                    }}
                  />
                  <button
                    type="button"
                    data-active={mobileSection === 'inbox' ? 'true' : 'false'}
                    onClick={() => setMobileSection('inbox')}
                    className={`relative z-10 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-bold transition-colors cursor-pointer ${
                      mobileSection === 'inbox'
                        ? 'text-[#002e6d] dark:text-[#85df7d]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Inbox</span>
                    {needsActionCount > 0 && (
                      <span className="px-1.5 py-px rounded-full text-[10px] font-extrabold leading-tight tabular-nums bg-rose-500 text-white">
                        {needsActionCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    data-active={mobileSection === 'notifications' ? 'true' : 'false'}
                    onClick={() => setMobileSection('notifications')}
                    className={`relative z-10 inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-bold transition-colors cursor-pointer ${
                      mobileSection === 'notifications'
                        ? 'text-[#002e6d] dark:text-[#85df7d]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{isEn ? 'Notifications' : 'Thông báo'}</span>
                    {unread > 0 && (
                      <span className="px-1.5 py-px rounded-full text-[10px] font-extrabold leading-tight tabular-nums bg-rose-500 text-white">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </button>
                </div>

                <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5">
                  <button
                    ref={filterBtnRef}
                    type="button"
                    onClick={() => {
                      setMobileRowMenuId(null);
                      setMobileFilterPos(computeAnchoredPos(filterBtnRef.current));
                      setMobileFilterOpen((prev) => !prev);
                    }}
                    aria-expanded={mobileFilterOpen}
                    aria-label={isEn ? 'Filter & Sort' : 'Lọc & Sắp xếp'}
                    className="relative w-9 h-9 grid place-items-center bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <ListFilter size={20} />
                    {(filterMode !== 'all' || order !== 'newest' || density !== 'detail') && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#002e6d] dark:bg-sky-400" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileFilterOpen(false);
                      setMobileRowMenuId(null);
                      setMobileSearchOpen(true);
                    }}
                    aria-expanded={false}
                    aria-label={isEn ? 'Search' : 'Tìm kiếm'}
                    className="w-9 h-9 grid place-items-center bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                  >
                    <Search size={20} />
                  </button>
                </div>
              </>
            ) : (
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 h-9 px-3 rounded-full bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 animate-in fade-in slide-in-from-right-4 duration-200 col-span-full">
                <Search size={15} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={mobileSearchQuery}
                  onChange={(e) => setMobileSearchQuery(e.target.value)}
                  placeholder={
                    isEn
                      ? mobileSection === 'notifications'
                        ? 'Search notifications...'
                        : 'Search inbox...'
                      : mobileSection === 'notifications'
                      ? 'Tìm kiếm thông báo...'
                      : 'Tìm kiếm trong Inbox...'
                  }
                  aria-label={isEn ? 'Search' : 'Tìm kiếm'}
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none border-none focus:ring-0 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchQuery('');
                    setMobileSearchOpen(false);
                  }}
                  aria-label={isEn ? 'Close search' : 'Đóng tìm kiếm'}
                  className="w-7 h-7 rounded-full grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>

          <div
            ref={tabSurfaceRef}
            className={`relative ${mobileSection === 'notifications' ? 'hidden xl:inline-grid' : 'inline-grid'} grid-flow-col auto-cols-max items-center gap-1 p-1 rounded-[10px] bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 justify-self-start`}
          >
            <div
              aria-hidden="true"
              className="sb-sliding-active-pill"
              style={{
                transform: `translate3d(${tabPill.x}px, 0, 0)`,
                width: `${tabPill.width}px`,
                height: `${tabPill.height}px`,
                opacity: tabPill.visible ? 1 : 0,
                top: '4px',
                left: '0px',
              }}
            />
            {tabOptions.map((opt) => {
              const active = opt.key === tab;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  onClick={() => setTab(opt.key)}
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

        {/* Row 2 Toolbar: Flush Left (Desktop only) */}
        <div className="hidden xl:grid grid-flow-col auto-cols-max items-center gap-2 justify-self-start max-w-full overflow-x-auto [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => setFilterMode((prev) => (prev === 'all' ? 'tasks' : 'all'))}
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
          >
            <ListFilter size={13} />
            <span>
              {filterMode === 'tasks'
                ? isEn ? 'Task updates' : 'Cập nhật công việc'
                : isEn ? 'Filter' : 'Lọc thông báo'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
          >
            <ArrowUpDown size={13} />
            <span>
              {isEn ? 'Sort: ' : 'Sắp xếp: '}
              {order === 'newest' ? (isEn ? 'Newest' : 'Mới nhất') : isEn ? 'Oldest' : 'Cũ nhất'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDensity((prev) => (prev === 'detail' ? 'compact' : 'detail'))}
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
          >
            <Rows3 size={13} />
            <span>
              {isEn ? 'View: ' : 'Hiển thị: '}
              {density === 'detail' ? (isEn ? 'Detailed' : 'Chi tiết') : isEn ? 'Compact' : 'Thu gọn'}
            </span>
          </button>

          {unread > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={() => void handleMarkAllRead()}
              className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[#002e6d] dark:text-sky-300 hover:bg-blue-100/70 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check size={13} />
              <span>{isEn ? 'Read all' : 'Đã đọc'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile-only Notifications Feed */}
      {mobileSection === 'notifications' && (
        <div className="xl:hidden space-y-3">
          {unread > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-1">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {unread} {isEn ? 'unread notifications' : 'thông báo chưa đọc'}
              </span>
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
                className="inline-grid grid-flow-col auto-cols-max items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[#002e6d] dark:text-sky-300 hover:bg-blue-100/70 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Check size={13} />
                <span>{isEn ? 'Mark all read' : 'Đã đọc tất cả'}</span>
              </button>
            </div>
          )}

          <section className="metal-fullbleed-list card-hub rounded-[14px] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {mobileNotificationsList.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                {isEn ? 'No notifications found.' : 'Không có thông báo nào.'}
              </div>
            ) : (
              mobileNotificationsList.map((n) => {
                const detail = formatNotificationDetail(n, notifLookups, lang);
                return (
                  <button
                    key={n.id}
                    type="button"
                    style={toneStyle(n)}
                    onClick={() => void handleOpenNotification(n)}
                    className="w-full text-left grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <NotificationIcon
                      dim={n.is_read}
                      message={n.message}
                      metadata={n.metadata}
                    />
                    <div className="min-w-0 grid gap-0.5">
                      <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                        <span
                          className={`text-xs font-bold truncate ${
                            n.is_read
                              ? 'text-slate-600 dark:text-slate-300'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {detail.smartTitle}
                        </span>
                        <span className="notif-chip rounded-full px-1.5 py-px text-[10px] font-semibold shrink-0">
                          {TONES[toneOf(n)].label}
                        </span>
                      </span>
                      <span className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        <PicText message={n.message} metadata={n.metadata} />
                      </span>
                      <time
                        className="text-[10.5px] text-slate-400 dark:text-slate-500"
                        dateTime={n.created_at}
                      >
                        {formatNotificationTimestamp(n.created_at, lang)}
                      </time>
                    </div>
                  </button>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* List */}
      <div className={`${mobileSection === 'notifications' ? 'hidden xl:block' : ''} space-y-3`}>

        <section className="metal-fullbleed-list card-hub rounded-[14px] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {filteredList.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              {isEn ? 'No items in this section.' : 'Không có mục nào cần xử lý trong mục này.'}
            </div>
          ) : (
            filteredList.map((entry) => {
              const isSaved = savedIds.includes(entry.id);
              const isArchived = archivedIds.includes(entry.id);

              if (entry.kind === 'borrow') {
                return (
                  <div
                    key={entry.id}
                    className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start xl:items-center gap-2.5 xl:gap-3 px-3 xl:px-4 ${
                      density === 'compact' ? 'py-2' : 'py-3.5'
                    } hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors`}
                  >
                    <span className="w-8 h-8 rounded-[9px] bg-amber-500/15 text-amber-600 dark:text-amber-400 grid place-items-center shrink-0">
                      <History size={16} />
                    </span>

                    <button
                      type="button"
                      onClick={() => navigate(entry.borrowHref || '/borrow-requests')}
                      className="min-w-0 text-left grid gap-0.5 cursor-pointer"
                    >
                      <span className="grid grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)] items-center gap-1.5 min-w-0 w-full">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.borrowTitle}
                        </span>
                        <span className="xl:hidden inline-grid">{renderCategoryBadge(entry.category)}</span>
                      </span>
                      {density === 'detail' && (
                        <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          {entry.borrowRequester}
                          {entry.borrowPurpose ? ` · ${entry.borrowPurpose}` : ''}
                        </span>
                      )}
                      <time
                        className="text-[10.5px] text-slate-400 dark:text-slate-500"
                        dateTime={entry.createdAt}
                      >
                        {formatNotificationTimestamp(entry.createdAt, lang)}
                      </time>
                    </button>

                    {/* Desktop: badge + 3 buttons */}
                    <div className="hidden xl:grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                      {renderCategoryBadge(entry.category)}
                      <button
                        type="button"
                        onClick={() => navigate(entry.borrowHref || '/borrow-requests')}
                        className="px-2.5 py-1 rounded-[7px] text-[11px] font-semibold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors cursor-pointer"
                      >
                        {isEn ? 'Open' : 'Mở xử lý'}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSaved(entry.id)}
                        title={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                        aria-label={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                        className={`w-7 h-7 rounded-[7px] grid place-items-center border transition-colors cursor-pointer ${
                          isSaved
                            ? 'bg-blue-50 border-blue-300 text-[#002e6d] dark:bg-blue-950/60 dark:border-blue-500/40 dark:text-sky-300'
                            : 'border-transparent text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Bookmark size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleArchived(entry.id)}
                        title={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                        aria-label={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                        className="w-7 h-7 rounded-[7px] grid place-items-center border border-transparent text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                      >
                        {isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                      </button>
                    </div>

                    {/* Mobile: ... menu button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        setMobileFilterOpen(false);
                        setMobileRowMenuPos(computeAnchoredPos(e.currentTarget));
                        setMobileRowMenuId((prev) => (prev === entry.id ? null : entry.id));
                      }}
                      aria-expanded={mobileRowMenuId === entry.id}
                      aria-label={isEn ? 'More actions' : 'Thao tác khác'}
                      className="grid xl:hidden w-8 h-8 rounded-[8px] place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>
                );
              }

              if (entry.kind === 'task') {
                return (
                  <div
                    key={entry.id}
                    className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start xl:items-center gap-2.5 xl:gap-3 px-3 xl:px-4 ${
                      density === 'compact' ? 'py-2' : 'py-3.5'
                    } hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors`}
                  >
                    {(() => {
                      const taskIconTone =
                        entry.category === 'mention'
                          ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                          : entry.category === 'approval'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : entry.taskSourceKind === 'project'
                              ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                              : entry.taskSourceKind === 'campaign'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : entry.taskSourceKind === 'chat'
                                  ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                  : 'bg-blue-500/15 text-[#002e6d] dark:text-sky-400';
                      const TaskSourceIcon =
                        entry.category === 'mention'
                          ? AtSign
                          : entry.category === 'approval'
                            ? CheckCircle2
                            : entry.taskSourceKind === 'project'
                              ? FolderKanban
                              : entry.taskSourceKind === 'campaign'
                                ? Megaphone
                                : entry.taskSourceKind === 'chat'
                                  ? MessageSquare
                                  : CheckSquare;
                      return (
                        <span className={`w-8 h-8 rounded-[9px] grid place-items-center shrink-0 ${taskIconTone}`}>
                          <TaskSourceIcon size={15} />
                        </span>
                      );
                    })()}

                    <button
                      type="button"
                      onClick={() => navigate(entry.taskHref || '/tasks')}
                      className="min-w-0 text-left grid gap-0.5 cursor-pointer"
                    >
                      <span className="grid grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)] items-center gap-1.5 min-w-0 w-full">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.taskTitle}
                        </span>
                        <span className="xl:hidden inline-grid">{renderCategoryBadge(entry.category)}</span>
                      </span>
                      {density === 'detail' && entry.taskSubtitle && (
                        <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          {entry.taskSubtitle}
                        </span>
                      )}
                      {entry.createdAt && (
                        <time
                          className="text-[10.5px] text-slate-400 dark:text-slate-500"
                          dateTime={entry.createdAt}
                        >
                          {formatNotificationTimestamp(entry.createdAt, lang)}
                        </time>
                      )}
                    </button>

                    {/* Desktop: badge + 3 buttons */}
                    <div className="hidden xl:grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                      {renderCategoryBadge(entry.category)}
                      <button
                        type="button"
                        onClick={() => navigate(entry.taskHref || '/tasks')}
                        className="px-2.5 py-1 rounded-[7px] text-[11px] font-semibold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors cursor-pointer"
                      >
                        {isEn ? 'Open' : 'Mở xử lý'}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSaved(entry.id)}
                        title={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                        aria-label={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                        className={`w-7 h-7 rounded-[7px] grid place-items-center border transition-colors cursor-pointer ${
                          isSaved
                            ? 'bg-blue-50 border-blue-300 text-[#002e6d] dark:bg-blue-950/60 dark:border-blue-500/40 dark:text-sky-300'
                            : 'border-transparent text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Bookmark size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleArchived(entry.id)}
                        title={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                        aria-label={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                        className="w-7 h-7 rounded-[7px] grid place-items-center border border-transparent text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                      >
                        {isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                      </button>
                    </div>

                    {/* Mobile: ... menu button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        setMobileFilterOpen(false);
                        setMobileRowMenuPos(computeAnchoredPos(e.currentTarget));
                        setMobileRowMenuId((prev) => (prev === entry.id ? null : entry.id));
                      }}
                      aria-expanded={mobileRowMenuId === entry.id}
                      aria-label={isEn ? 'More actions' : 'Thao tác khác'}
                      className="grid xl:hidden w-8 h-8 rounded-[8px] place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>
                );
              }

              const notification = entry.notification!;
              const detail = formatNotificationDetail(notification, notifLookups, lang);

              return (
                <div
                  key={notification.id}
                  style={toneStyle(notification)}
                  className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start xl:items-center gap-2.5 xl:gap-3 px-3 xl:px-4 ${
                    density === 'compact' ? 'py-2' : 'py-3.5'
                  } hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors`}
                >
                  <NotificationIcon
                    dim={notification.is_read}
                    message={notification.message}
                    metadata={notification.metadata}
                    entityType={notification.entity_type}
                    isMention={entry.category === 'mention'}
                  />

                  <button
                    type="button"
                    onClick={() => void handleOpenNotification(notification)}
                    className="min-w-0 text-left grid gap-0.5 cursor-pointer"
                  >
                    <span className="grid grid-cols-[minmax(0,auto)_auto_auto] xl:grid-cols-[minmax(0,auto)_auto] justify-start items-center gap-2 min-w-0 w-full">
                      <span
                        className={`text-xs font-bold truncate ${
                          notification.is_read
                            ? 'text-slate-600 dark:text-slate-300'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {detail.smartTitle}
                      </span>
                      <span className="notif-chip rounded-full px-1.5 py-px text-[10px] font-semibold w-fit whitespace-nowrap shrink-0">
                        {TONES[toneOf(notification)].label}
                      </span>
                      <span className="xl:hidden">{renderCategoryBadge(entry.category)}</span>
                    </span>
                    {density === 'detail' && (
                      <>
                        <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          <PicText message={notification.message} metadata={notification.metadata} />
                        </span>
                        <NotificationDetailMeta detail={detail} />
                      </>
                    )}
                    <time
                      className="text-[10.5px] text-slate-400 dark:text-slate-500"
                      dateTime={notification.created_at}
                    >
                      {formatNotificationTimestamp(notification.created_at, lang)}
                    </time>
                  </button>

                  {/* Desktop: badge + 3 buttons */}
                  <div className="hidden xl:grid grid-flow-col auto-cols-max items-center gap-2 shrink-0">
                    {renderCategoryBadge(entry.category)}
                    <button
                      type="button"
                      onClick={() => void handleOpenNotification(notification)}
                      className="px-2.5 py-1 rounded-[7px] text-[11px] font-semibold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors cursor-pointer"
                    >
                      {isEn ? 'Open' : 'Mở xử lý'}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSaved(notification.id)}
                      title={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                      aria-label={isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                      className={`w-7 h-7 rounded-[7px] grid place-items-center border transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-blue-50 border-blue-300 text-[#002e6d] dark:bg-blue-950/60 dark:border-blue-500/40 dark:text-sky-300'
                          : 'border-transparent text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <Bookmark size={14} />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleArchived(notification.id)}
                      title={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                      aria-label={isArchived ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                      className="w-7 h-7 rounded-[7px] grid place-items-center border border-transparent text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      {isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                    </button>
                  </div>

                  {/* Mobile: ... menu button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      setMobileFilterOpen(false);
                      setMobileRowMenuPos(computeAnchoredPos(e.currentTarget));
                      setMobileRowMenuId((prev) => (prev === notification.id ? null : notification.id));
                    }}
                    aria-expanded={mobileRowMenuId === notification.id}
                    aria-label={isEn ? 'More actions' : 'Thao tác khác'}
                    className="grid xl:hidden w-8 h-8 rounded-[8px] place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </div>
              );
            })
          )}
        </section>

        {tab === 'needs_action' && recentTaskUpdates.length > 0 && (
          <section className="card-hub rounded-[14px] p-4 space-y-2.5 mt-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isEn ? 'Detailed Task Activity' : 'Biến động công việc chi tiết'}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {recentTaskUpdates.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => navigate(task.href)}
                  className="w-full text-left py-2.5 px-1.5 rounded-[8px] hover:bg-slate-50/90 dark:hover:bg-slate-800/40 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {task.contextLabel}
                      {task.mentionCount > 0 ? ` · @${task.mentionCount}` : ''}
                      {task.commentCount > 0 ? ` · ${task.commentCount} bình luận` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#002e6d] dark:text-sky-400">
                    {isEn ? 'Open' : 'Xem'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Mobile Filter & Sort Dropdown via createPortal */}
      {mobileFilterOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] xl:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Filter & Sort' : 'Lọc & Sắp xếp'}
          >
            <div onClick={() => setMobileFilterOpen(false)} className="absolute inset-0 bg-transparent" />
            <div
              style={
                {
                  '--ip-flt-top': `${mobileFilterPos.top}px`,
                  '--ip-flt-right': `${mobileFilterPos.right}px`,
                } as React.CSSProperties
              }
              className="dropdown-liquid-glass fixed top-[var(--ip-flt-top)] right-[var(--ip-flt-right)] w-60 max-w-[calc(100vw-24px)] p-2.5 rounded-[14px] bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700 shadow-2xl grid grid-cols-1 gap-2 animate-in zoom-in-95 fade-in duration-150"
            >
              {/* Lọc */}
              <div className="grid gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                  {isEn ? 'Filter' : 'Lọc'}
                </span>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[8px] bg-slate-100/80 dark:bg-slate-800/70">
                  {(
                    [
                      { key: 'all', label: isEn ? 'All' : 'Tất cả' },
                      { key: 'tasks', label: isEn ? 'Tasks' : 'Công việc' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setFilterMode(opt.key)}
                      className={`py-1.5 px-2 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                        filterMode === opt.key
                          ? 'bg-[#002e6d] text-white dark:bg-[#0055b8] dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sắp xếp */}
              <div className="grid gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                  {isEn ? 'Sort' : 'Sắp xếp'}
                </span>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[8px] bg-slate-100/80 dark:bg-slate-800/70">
                  {(
                    [
                      { key: 'newest', label: isEn ? 'Newest' : 'Mới nhất' },
                      { key: 'oldest', label: isEn ? 'Oldest' : 'Cũ nhất' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setOrder(opt.key)}
                      className={`py-1.5 px-2 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                        order === opt.key
                          ? 'bg-[#002e6d] text-white dark:bg-[#0055b8] dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hiển thị */}
              <div className="grid gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                  {isEn ? 'View' : 'Hiển thị'}
                </span>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[8px] bg-slate-100/80 dark:bg-slate-800/70">
                  {(
                    [
                      { key: 'detail', label: isEn ? 'Detailed' : 'Chi tiết' },
                      { key: 'compact', label: isEn ? 'Compact' : 'Thu gọn' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setDensity(opt.key)}
                      className={`py-1.5 px-2 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                        density === opt.key
                          ? 'bg-[#002e6d] text-white dark:bg-[#0055b8] dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {unread > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => {
                    setMobileFilterOpen(false);
                    void handleMarkAllRead();
                  }}
                  className="w-full py-2 px-2.5 rounded-[8px] text-xs font-bold bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[#002e6d] dark:text-sky-300 grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{isEn ? 'Mark all read' : 'Đánh dấu đã đọc tất cả'}</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Row ... Actions Menu via createPortal */}
      {mobileRowMenuId &&
        typeof document !== 'undefined' &&
        (() => {
          const activeEntry = filteredList.find((item) => item.id === mobileRowMenuId);
          if (!activeEntry) return null;
          const isSaved = savedIds.includes(activeEntry.id);
          const isArchived = archivedIds.includes(activeEntry.id);
          return createPortal(
            <div
              className="fixed inset-0 z-[120] xl:hidden"
              role="dialog"
              aria-modal="true"
              aria-label={isEn ? 'Row actions' : 'Thao tác'}
            >
              <div onClick={() => setMobileRowMenuId(null)} className="absolute inset-0 bg-transparent" />
              <div
                style={
                  {
                    '--ip-row-top': `${mobileRowMenuPos.top}px`,
                    '--ip-row-right': `${mobileRowMenuPos.right}px`,
                  } as React.CSSProperties
                }
                className="dropdown-liquid-glass fixed top-[var(--ip-row-top)] right-[var(--ip-row-right)] w-52 max-w-[calc(100vw-24px)] p-1.5 rounded-[14px] bg-white dark:bg-[#0a192f] border border-slate-200/90 dark:border-slate-700 shadow-2xl grid grid-cols-1 gap-1 animate-in zoom-in-95 fade-in duration-150"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMobileRowMenuId(null);
                    if (activeEntry.kind === 'borrow') {
                      navigate(activeEntry.borrowHref || '/borrow-requests');
                    } else if (activeEntry.kind === 'task') {
                      navigate(activeEntry.taskHref || '/tasks');
                    } else if (activeEntry.notification) {
                      void handleOpenNotification(activeEntry.notification);
                    }
                  }}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-slate-800/80 text-xs font-semibold text-[#002e6d] dark:text-sky-300 grid grid-cols-[auto_1fr] items-center gap-2 text-left transition-colors cursor-pointer"
                >
                  <Check size={14} className="shrink-0" />
                  <span className="truncate">{isEn ? 'Open' : 'Mở xử lý'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    toggleSaved(activeEntry.id);
                    setMobileRowMenuId(null);
                  }}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-[8px] hover:bg-slate-100 dark:hover:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200 grid grid-cols-[auto_1fr] items-center gap-2 text-left transition-colors cursor-pointer"
                >
                  <Bookmark size={14} className={isSaved ? 'text-[#002e6d] dark:text-sky-400' : ''} />
                  <span className="truncate">
                    {isSaved ? (isEn ? 'Unpin' : 'Bỏ ghim') : isEn ? 'Pin' : 'Ghim'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    toggleArchived(activeEntry.id);
                    setMobileRowMenuId(null);
                  }}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-[8px] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 grid grid-cols-[auto_1fr] items-center gap-2 text-left transition-colors cursor-pointer"
                >
                  {isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                  <span className="truncate">
                    {isArchived
                      ? isEn ? 'Restore' : 'Khôi phục'
                      : isEn ? 'Done / Archive' : 'Đã xử lý / Lưu trữ'}
                  </span>
                </button>
              </div>
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
