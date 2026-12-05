import React from 'react';
import {
  BarChart2, Layers, CheckSquare, FolderKanban, Megaphone, User, Users,
  Box, History, MessageSquare, AtSign, AlertTriangle,
  Clock, CheckCircle2, ExternalLink, Plus, TrendingUp, SlidersHorizontal, Network,
  Home, Bell, Mail
} from '../common/icons';
import type { EnrichedSidebarTask, EnrichedProjectTrack } from '../../hooks/useSidebarTrackingData';
import { displayDate } from '../../lib/workflowHub';
import { StylizedPinIcon } from '../common/StylizedPinIcon';
import { CommentPreviewPopover } from '../common/CommentPreviewPopover';

export interface DrillMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  /** Route path to navigate when clicked (for root nav links or leaf navigation items) */
  path?: string;
  /** Target DrillNode ID if this item drills down into a child level */
  targetNodeId?: string;
  /** Task ID if this item supports 1-click Staff Pin/Unpin */
  pinTaskId?: string;
  /** Associated entity type and ID for notification dismissal */
  entityKind?: 'task' | 'project' | 'campaign';
  entityId?: string;
  isPinned?: boolean;
  isMentioned?: boolean;
  hasUnreadMention?: boolean;
  isCommented?: boolean;
  hasUnreadComment?: boolean;
  inlineBadge?: React.ReactNode;
  rightBadge?: React.ReactNode;
  variant?: 'default' | 'priority' | 'danger';
  onAction?: () => void;
}

export interface DrillNode {
  id: string;
  title: string;
  headerPath?: string;
  items: DrillMenuItem[];
}

export interface SidebarGroupModel {
  id: string;
  title: string;
  accentColor: string;
  accentSoft: string;
  badgeCount: number;
  hasUnreadSignal: boolean;
  pinnedCount: number;
  rootNodeId: string;
  nodes: Record<string, DrillNode>;
}

function SignalBadges({
  isPinned,
  isMentioned,
  hasUnreadMention,
  isCommented,
  hasUnreadComment,
  entityKind,
  entityId,
  label,
}: {
  isPinned?: boolean;
  isMentioned?: boolean;
  hasUnreadMention?: boolean;
  isCommented?: boolean;
  hasUnreadComment?: boolean;
  entityKind?: 'task' | 'project' | 'campaign';
  entityId?: string;
  label?: string;
}) {
  if (!isPinned && !isMentioned && !isCommented) return null;
  return (
    <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 ml-1">
      {isPinned && (
        <span title="Đã được ghim" className="inline-grid place-items-center text-slate-500 dark:text-slate-300">
          <StylizedPinIcon size={11.5} pinned />
        </span>
      )}
      {isMentioned && (
        <span title="Được nhắc tên (@)" className="relative inline-grid place-items-center">
          <AtSign size={11.5} className="text-rose-500" />
          {hasUnreadMention && (
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-red-500 rounded-full" />
          )}
        </span>
      )}
      {isCommented && (
        entityKind && entityId ? (
          <span onClick={(e) => e.stopPropagation()} className="inline-grid place-items-center">
            <CommentPreviewPopover
              entityType={entityKind}
              entityId={entityId}
              entityTitle={label}
              hasUnreadDot={hasUnreadComment}
              iconSize={11.5}
            />
          </span>
        ) : (
          <span title="Có bình luận" className="relative inline-grid grid-flow-col auto-cols-max items-center">
            <MessageSquare size={11.5} className="text-blue-500" />
            {hasUnreadComment && (
              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-red-500 rounded-full" />
            )}
          </span>
        )
      )}
    </span>
  );
}

function NavSignalBadge({
  unreadCount,
}: {
  unreadCount: number;
  pinnedCount?: number;
}) {
  if (unreadCount <= 0) return null;
  return (
    <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1 ml-1">
      {unreadCount > 0 && (
        <span title="Có bình luận / nhắc đến mới" className="relative inline-grid place-items-center">
          <MessageSquare size={13} className="text-blue-500" />
          <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-red-500 rounded-full shadow-xs" />
        </span>
      )}
    </span>
  );
}

function CountPill({
  count,
  tone = 'neutral',
  title,
}: {
  count: number | string;
  tone?: 'neutral' | 'blue' | 'amber' | 'danger' | 'emerald';
  title?: string;
}) {
  const toneCls =
    tone === 'danger'
      ? 'bg-red-500 text-white shadow-xs'
      : tone === 'amber'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
      : tone === 'blue'
      ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
      : tone === 'emerald'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : 'bg-slate-500/12 text-slate-600 dark:text-slate-300';

  return (
    <span
      title={title}
      className={`inline-grid place-items-center min-w-[20px] h-5 px-1.5 rounded-full font-bold text-[10.5px] leading-none ${toneCls}`}
    >
      {typeof count === 'number' && count > 99 ? '99+' : count}
    </span>
  );
}

function registerTaskDetailNode(
  nodes: Record<string, DrillNode>,
  prefix: string,
  t: EnrichedSidebarTask,
  onTogglePin: (taskId: string) => void
): string {
  const detailNodeId = `${prefix}:task:${t.id}`;
  const statusLabel = t.isDone
    ? 'Hoàn thành'
    : t.isOverdue
    ? 'Quá hạn'
    : (t.task.workflow_status || t.task.status || 'Đang mở').replace(/_/g, ' ');
  const priorityLabel = (t.task.priority || 'medium').toUpperCase();
  const dueLabel = t.task.due_date ? displayDate(t.task.due_date) : 'Chưa đặt hạn';
  const assigneeLabel = t.task.assignee?.name || 'Chưa phân công';

  const detailItems: DrillMenuItem[] = [
    {
      id: `${detailNodeId}:open`,
      label: 'Mở chi tiết công việc',
      sublabel: t.title,
      icon: <ExternalLink size={15} className="text-blue-600 dark:text-blue-400" />,
      path: t.href,
      variant: 'priority',
    },
    {
      id: `${detailNodeId}:pin`,
      label: t.isPinned ? 'Bỏ ghim công việc này' : 'Ghim ưu tiên công việc',
      sublabel: t.isPinned ? 'Đang được ghim trên Sidebar' : 'Ghim để theo dõi nhanh trên Sidebar',
      icon: (
        <StylizedPinIcon
          size={15}
          pinned={t.isPinned}
          className={t.isPinned ? 'text-slate-800 dark:text-slate-100' : 'text-gray-400'}
        />
      ),
      onAction: () => onTogglePin(t.id),
    },
  ];

  if (t.latestNote) {
    detailItems.push({
      id: `${detailNodeId}:note`,
      label: t.isMentioned ? 'Nhắc tên / Thông báo mới nhất' : 'Bình luận mới nhất',
      sublabel: t.latestNote,
      icon: t.isMentioned ? (
        <AtSign size={15} className="text-rose-500" />
      ) : (
        <MessageSquare size={15} className="text-blue-500" />
      ),
      path: t.href,
      inlineBadge: t.latestNoteUnread ? (
        <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[9px] font-bold">
          Mới
        </span>
      ) : undefined,
    });
  }

  detailItems.push(
    {
      id: `${detailNodeId}:meta`,
      label: `Trạng thái: ${statusLabel}`,
      sublabel: `Ưu tiên: ${priorityLabel} · Hạn: ${dueLabel}`,
      icon: t.isOverdue ? (
        <AlertTriangle size={15} className="text-rose-500" />
      ) : (
        <Clock size={15} className="text-sky-500" />
      ),
      path: t.href,
      variant: t.isOverdue ? 'danger' : 'default',
    },
    {
      id: `${detailNodeId}:pic`,
      label: `PIC: ${assigneeLabel}`,
      sublabel: t.contextLabel,
      icon: <User size={15} className="text-indigo-500" />,
      path: t.href,
    }
  );

  detailItems.forEach(item => {
    item.entityKind = 'task';
    item.entityId = t.id;
  });

  nodes[detailNodeId] = {
    id: detailNodeId,
    title: t.title,
    headerPath: t.href,
    items: detailItems,
  };

  return detailNodeId;
}

function buildTaskMenuItem(
  nodes: Record<string, DrillNode>,
  prefix: string,
  t: EnrichedSidebarTask,
  onTogglePin: (taskId: string) => void
): DrillMenuItem {
  const detailNodeId = registerTaskDetailNode(nodes, prefix, t, onTogglePin);
  const hasPrioritySignal = t.hasUnreadMention || t.hasUnreadComment || t.latestNoteUnread;

  const subParts: string[] = [];
  if (t.latestNote) {
    subParts.push(t.latestNote);
  } else {
    if (t.contextLabel) subParts.push(t.contextLabel);
    if (t.task.due_date) subParts.push(`Hạn ${displayDate(t.task.due_date)}`);
  }

  const icon = t.isPinned ? (
    <StylizedPinIcon size={15} pinned className="text-slate-700 dark:text-slate-200 shrink-0" />
  ) : t.isMentioned ? (
    <AtSign size={15} className="text-rose-500 shrink-0" />
  ) : t.isCommented ? (
    <MessageSquare size={15} className="text-blue-500 shrink-0" />
  ) : t.isOverdue ? (
    <AlertTriangle size={15} className="text-rose-500 shrink-0" />
  ) : t.isDone ? (
    <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
  ) : (
    <CheckSquare size={15} className="text-slate-500 shrink-0" />
  );

  const focusHref = hasPrioritySignal
    ? `${t.href}${t.href.includes('?') ? '&' : '?'}focus=comments`
    : t.href;
  return {
    id: `${prefix}:row:${t.id}`,
    label: t.title,
    sublabel: subParts.join(' · '),
    icon,
    path: focusHref,
    targetNodeId: detailNodeId,
    pinTaskId: t.id,
    entityKind: 'task',
    entityId: t.id,
    isPinned: t.isPinned,
    isMentioned: t.isMentioned,
    hasUnreadMention: t.hasUnreadMention,
    isCommented: t.isCommented,
    hasUnreadComment: t.hasUnreadComment,
    inlineBadge: (
      <SignalBadges
        isPinned={t.isPinned}
        isMentioned={t.isMentioned}
        hasUnreadMention={t.hasUnreadMention}
        isCommented={t.isCommented}
        hasUnreadComment={t.hasUnreadComment}
        entityKind="task"
        entityId={t.id}
        label={t.title}
      />
    ),
    variant: t.isOverdue && !t.isDone ? 'danger' : hasPrioritySignal ? 'priority' : 'default',
  };
}

export type SidebarSectionKey = 'work' | 'chat' | 'assets' | 'borrow' | 'members' | 'reports';

export function buildSidebarGroups({
  t,
  role: _role,
  isLeader: _isLeader,
  canManageBorrow,
  canBorrow,
  enrichedTasks,
  enrichedTracks,
  summary,
  togglePin,
  includeProfileInTree: _includeProfileInTree = true,
  workOnly = false,
  activeSection,
  inboxUnread = 0,
  isDismissed,
  canAddAsset = false,
}: {
  t: (key: any) => string;
  role: string;
  isLeader: boolean;
  canManageBorrow: boolean;
  canBorrow: boolean;
  enrichedTasks: EnrichedSidebarTask[];
  enrichedTracks: EnrichedProjectTrack[];
  summary: ReturnType<typeof import('../../hooks/useSidebarTrackingData').useSidebarTrackingData>['summary'];
  togglePin: (taskId: string) => void;
  includeProfileInTree?: boolean;
  workOnly?: boolean;
  activeSection?: SidebarSectionKey;
  inboxUnread?: number;
  isDismissed?: (key: string) => boolean;
  canAddAsset?: boolean;
}): SidebarGroupModel[] {
  const canViewReports = true;

  // ==========================================
  // GROUP 1: MAIN (Dashboard [plain], Workflow Management [drill-down])
  // ==========================================
  const mainNodes: Record<string, DrillNode> = {};
  const mainRootItems: DrillMenuItem[] = [];

  // Workflow Management Drill-down (Level 2 & Level 3)
  // Only tasks with active unread notifications
  const wfPriorityTasks = enrichedTasks
    .filter(
      task =>
        (task.hasUnreadMention || task.hasUnreadComment || task.latestNoteUnread) &&
        (task.task.project_id || task.task.campaign_id || task.task.workflow_phase_id) &&
        !(isDismissed && isDismissed(`task:${task.id}`))
    )
    .slice(0, 8);

  const unreadWfTracks = enrichedTracks.filter(
    tr =>
      (tr.hasUnreadSignal || tr.hasUnreadMention || tr.hasUnreadComment) &&
      !(isDismissed && isDismissed(`track:${tr.key}`))
  );

  const wfTrackItems: DrillMenuItem[] = unreadWfTracks.slice(0, 8).map(tr => {
    const trackNodeId = `main:wf:track:${tr.key}`;
    const trackUnreadTasks = tr.tasks.filter(
      task =>
        (task.hasUnreadMention || task.hasUnreadComment || task.latestNoteUnread) &&
        !(isDismissed && isDismissed(`task:${task.id}`))
    );

    mainNodes[trackNodeId] = {
      id: trackNodeId,
      title: tr.name,
      headerPath: tr.workflowHref,
      items: [
        {
          id: `${trackNodeId}:open`,
          label: `Mở Workflow: ${tr.name}`,
          sublabel: `${tr.track.phases.length} chặng · ${tr.openCount} việc đang mở`,
          icon: <ExternalLink size={15} className="text-blue-600 dark:text-blue-400" />,
          path: tr.workflowHref,
          variant: 'priority',
          entityKind: tr.kind,
          entityId: String(tr.track.entity_id),
        },
        ...(trackUnreadTasks.length > 0
          ? trackUnreadTasks
              .slice(0, 8)
              .map(task => buildTaskMenuItem(mainNodes, trackNodeId, task, togglePin))
          : [
              {
                id: `${trackNodeId}:empty`,
                label: 'Không có thông báo mới',
                icon: <CheckCircle2 size={15} className="text-emerald-500" />,
                path: tr.workflowHref,
              },
            ]),
      ],
    };

    const firstUnreadTask = trackUnreadTasks[0];
    const trackJumpHref = firstUnreadTask
      ? `${tr.workflowHref}${tr.workflowHref.includes('?') ? '&' : '?'}task=${encodeURIComponent(firstUnreadTask.id)}&focus=comments`
      : `${tr.projectsHref}${tr.projectsHref.includes('?') ? '&' : '?'}focus=comments`;
    return {
      id: `main:wf:item:${tr.key}`,
      label: tr.name,
      sublabel: `${tr.kind === 'campaign' ? 'Chiến dịch' : 'Dự án'} · ${tr.openCount} việc mở`,
      icon: (
        <Layers
          size={15}
          className={tr.kind === 'campaign' ? 'text-amber-500' : 'text-violet-500'}
        />
      ),
      path: trackJumpHref,
      targetNodeId: trackNodeId,
      entityKind: tr.kind,
      entityId: String(tr.track.entity_id),
      inlineBadge: (
        <SignalBadges
          isPinned={tr.pinnedCount > 0}
          isMentioned={tr.mentionCount > 0}
          hasUnreadMention={tr.hasUnreadMention}
          isCommented={tr.commentCount > 0}
          hasUnreadComment={tr.hasUnreadComment}
          entityKind={tr.kind}
          entityId={String(tr.track.entity_id)}
          label={tr.name}
        />
      ),
      rightBadge: <CountPill count={trackUnreadTasks.length || 1} tone="blue" />,
      variant: 'priority',
    };
  });

  const activeWorkflowItems = [
    ...wfPriorityTasks.map(task =>
      buildTaskMenuItem(mainNodes, 'main:wf:prio', task, togglePin)
    ),
    ...wfTrackItems,
  ];

  mainNodes['main:workflow'] = {
    id: 'main:workflow',
    title: t('nav.home'),
    headerPath: '/workflow',
    items: activeWorkflowItems.length > 0
      ? activeWorkflowItems
      : [
          {
            id: 'main:workflow:empty',
            label: 'Không có thông báo mới',
            sublabel: 'Tất cả tiến độ đã được kiểm tra',
            icon: <CheckCircle2 size={15} className="text-emerald-500" />,
            path: '/workflow',
          },
        ],
  };

  const wfPinnedCount = enrichedTracks.reduce((acc, tr) => acc + tr.pinnedCount, 0);

  mainRootItems.push({
    id: 'main:root:workflow',
    label: t('nav.home'),
    icon: <Layers size={18} />,
    path: '/workflow',
    targetNodeId: 'main:workflow',
    inlineBadge: (
      <NavSignalBadge unreadCount={activeWorkflowItems.length} pinnedCount={0} />
    ),
  });

  mainNodes['main:root'] = {
    id: 'main:root',
    title: t('nav.main'),
    items: mainRootItems,
  };

  // ==========================================
  // GROUP 2: TASK / PROJECTS (Tasks [plain], Projects/Campaigns [drill-down], Profile [plain], Departments [plain])
  // ==========================================
  const tpNodes: Record<string, DrillNode> = {};
  const tpRootItems: DrillMenuItem[] = [];

  // 2.1 Tasks (Plain button, no drill-down)
  tpRootItems.push({
    id: 'tp:root:tasks',
    label: t('nav.tasks'),
    icon: <CheckSquare size={18} />,
    path: '/tasks',
  });

  // 2.2 Projects & Campaigns (Drill-down with notifications only)
  const projPriorityTasks = enrichedTasks
    .filter(
      task =>
        (task.hasUnreadMention || task.hasUnreadComment || task.latestNoteUnread) &&
        (task.task.project_id || task.task.campaign_id) &&
        !(isDismissed && isDismissed(`task:${task.id}`))
    )
    .slice(0, 8);

  const unreadProjTracks = enrichedTracks.filter(
    tr =>
      (tr.hasUnreadSignal || tr.hasUnreadMention || tr.hasUnreadComment) &&
      !(isDismissed && isDismissed(`track:${tr.key}`))
  );

  const projectBranchItems: DrillMenuItem[] = unreadProjTracks.slice(0, 9).map(tr => {
    const pNodeId = `tp:proj:${tr.key}`;
    const trackUnreadTasks = tr.tasks.filter(
      task =>
        (task.hasUnreadMention || task.hasUnreadComment || task.latestNoteUnread) &&
        !(isDismissed && isDismissed(`task:${task.id}`))
    );

    tpNodes[pNodeId] = {
      id: pNodeId,
      title: tr.name,
      headerPath: tr.projectsHref,
      items: [
        {
          id: `${pNodeId}:open`,
          label: `Mở ${tr.kind === 'campaign' ? 'Chiến dịch' : 'Dự án'}: ${tr.name}`,
          sublabel: `${tr.openCount} việc đang mở · ${tr.doneCount} hoàn thành`,
          icon: <ExternalLink size={15} className="text-blue-600 dark:text-blue-400" />,
          path: tr.projectsHref,
          variant: 'priority',
          entityKind: tr.kind,
          entityId: String(tr.track.entity_id),
        },
        ...(trackUnreadTasks.length > 0
          ? trackUnreadTasks
              .slice(0, 8)
              .map(task => buildTaskMenuItem(tpNodes, pNodeId, task, togglePin))
          : [
              {
                id: `${pNodeId}:empty`,
                label: 'Không có thông báo mới',
                icon: <CheckCircle2 size={15} className="text-emerald-500" />,
                path: tr.projectsHref,
              },
            ]),
      ],
    };

    const projJumpHref = `${tr.projectsHref}${tr.projectsHref.includes('?') ? '&' : '?'}focus=comments`;
    return {
      id: `tp:proj:item:${tr.key}`,
      label: tr.name,
      sublabel: `${tr.kind === 'campaign' ? 'Campaign' : 'Project'} · ${tr.openCount} việc mở`,
      icon: tr.kind === 'campaign' ? (
        <Megaphone size={15} className="text-amber-500" />
      ) : (
        <FolderKanban size={15} className="text-violet-500" />
      ),
      path: projJumpHref,
      targetNodeId: pNodeId,
      entityKind: tr.kind,
      entityId: String(tr.track.entity_id),
      inlineBadge: (
        <SignalBadges
          isPinned={tr.pinnedCount > 0}
          isMentioned={tr.mentionCount > 0}
          hasUnreadMention={tr.hasUnreadMention}
          isCommented={tr.commentCount > 0}
          hasUnreadComment={tr.hasUnreadComment}
          entityKind={tr.kind}
          entityId={String(tr.track.entity_id)}
          label={tr.name}
        />
      ),
      rightBadge: <CountPill count={trackUnreadTasks.length || 1} tone="blue" />,
      variant: 'priority',
    };
  });

  const activeProjItems = [
    ...projPriorityTasks.map(task =>
      buildTaskMenuItem(tpNodes, 'tp:proj:prio', task, togglePin)
    ),
    ...projectBranchItems,
  ];

  tpNodes['tp:projects'] = {
    id: 'tp:projects',
    title: t('nav.projects'),
    headerPath: '/projects',
    items: activeProjItems.length > 0
      ? activeProjItems
      : [
          {
            id: 'tp:projects:empty',
            label: 'Không có thông báo mới',
            sublabel: 'Tất cả dự án & công việc đã được kiểm tra',
            icon: <CheckCircle2 size={15} className="text-emerald-500" />,
            path: '/projects',
          },
        ],
  };

  tpRootItems.push({
    id: 'tp:root:projects',
    label: t('nav.projects'),
    icon: <FolderKanban size={18} />,
    path: '/projects',
    targetNodeId: 'tp:projects',
    inlineBadge: (
      <NavSignalBadge unreadCount={activeProjItems.length} pinnedCount={0} />
    ),
  });


  tpNodes['tp:root'] = {
    id: 'tp:root',
    title: t('nav.tasksProj'),
    items: tpRootItems,
  };

  // ==========================================
  // GROUP 3: ASSETS (Inventory [plain], Borrow Requests [plain])
  // ==========================================
  const assetNodes: Record<string, DrillNode> = {};
  const borrowPath = canManageBorrow ? '/borrow-requests' : '/borrow-requests?scope=mine';
  const borrowLabel = canManageBorrow ? t('nav.borrow') : t('nav.myBorrow');

  assetNodes['assets:root'] = {
    id: 'assets:root',
    title: t('nav.assets'),
    items: [
      {
        id: 'assets:root:inventory',
        label: t('nav.inventory'),
        icon: <Box size={18} />,
        path: '/assets',
      },
      ...(canBorrow ? [{
        id: 'assets:root:borrow',
        label: borrowLabel,
        icon: <History size={18} />,
        path: borrowPath,
        rightBadge:
          summary.counts.borrowCount > 0 ? (
            <CountPill
              count={summary.counts.borrowCount}
              tone="danger"
              title="Đơn cần duyệt / mượn"
            />
          ) : undefined,
      }] : []),
    ],
  };

  // ==========================================
  // GROUP 4: TEAM & REPORT (Team [plain], Members [plain], Reports [plain])
  // ==========================================
  const trNodes: Record<string, DrillNode> = {};
  const trRootItems: DrillMenuItem[] = [
    {
      id: 'tr:root:members',
      label: t('nav.members'),
      icon: <Users size={18} />,
      path: '/members',
    },
  ];

  if (canViewReports) {
    trRootItems.push({
      id: 'tr:root:reports',
      label: t('nav.reports'),
      icon: <BarChart2 size={18} />,
      path: '/reports',
    });
  }

  trNodes['tr:root'] = {
    id: 'tr:root',
    title: t('nav.teamRep'),
    items: trRootItems,
  };

  const unifiedAccent = '#2563EB';
  const unifiedAccentSoft = 'rgba(37, 99, 235, 0.14)';

  const resolvedSection: SidebarSectionKey | undefined =
    activeSection ?? (workOnly ? 'work' : undefined);

  if (resolvedSection === 'work') {
    const workQuickItems: DrillMenuItem[] = [
      {
        id: 'work:root:home',
        label: t('nav.overview'),
        icon: <Home size={18} />,
        path: '/home',
      },
      {
        id: 'work:root:updates',
        label: t('nav.overview') === 'Overview' ? 'Notification' : 'Thông báo',
        icon: <Bell size={18} />,
        path: '/updates',
      },
      {
        id: 'work:root:inbox',
        label: 'Inbox',
        icon: <Mail size={18} />,
        path: '/inbox',
        rightBadge:
          inboxUnread > 0 ? (
            <CountPill
              count={inboxUnread}
              tone="danger"
              title="Mục cần xử lý"
            />
          ) : undefined,
      },
    ];
    const workSubItems = [...mainRootItems, ...tpRootItems].filter(
      (item) => item.id !== 'main:root:dashboard'
    );
    const workNodes: Record<string, DrillNode> = {
      ...mainNodes,
      ...tpNodes,
      'work:root': {
        id: 'work:root',
        title: 'WORK',
        items: [...workQuickItems, ...workSubItems],
      },
    };
    return [
      {
        id: 'work',
        title: 'WORK',
        accentColor: unifiedAccent,
        accentSoft: unifiedAccentSoft,
        badgeCount: summary.counts.workflowCount + summary.counts.projectCount,
        hasUnreadSignal: summary.counts.workflowCount > 0 || summary.counts.projectCount > 0,
        pinnedCount: wfPinnedCount,
        rootNodeId: 'work:root',
        nodes: workNodes,
      },
    ];
  }

  if (resolvedSection === 'assets') {
    const isEn = t('nav.overview') === 'Overview';
    const assetsSectionItems: DrillMenuItem[] = [
      {
        id: 'assets:root:inventory',
        label: isEn ? 'Asset List' : 'List thiết bị',
        icon: <Box size={18} />,
        path: '/assets',
      },
      ...(canManageBorrow
        ? [
            {
              id: 'assets:root:borrow-approve',
              label: isEn ? 'Borrow Approvals' : 'Duyệt mượn trả',
              icon: <History size={18} />,
              path: '/borrow-requests',
              rightBadge:
                summary.counts.borrowCount > 0 ? (
                  <CountPill
                    count={summary.counts.borrowCount}
                    tone="danger"
                    title={isEn ? 'Pending approvals' : 'Đơn cần duyệt'}
                  />
                ) : undefined,
            },
          ]
        : canBorrow
        ? [
            {
              id: 'assets:root:my-borrow',
              label: isEn ? 'My Borrow / Return' : 'Mượn / Trả của tôi',
              icon: <History size={18} />,
              path: '/borrow-requests?scope=mine',
            },
          ]
        : []),
      ...(canAddAsset
        ? [
            {
              id: 'assets:root:add',
              label: isEn ? 'Add Asset' : 'Thêm thiết bị',
              icon: <Plus size={18} />,
              path: '/assets?action=new',
            },
          ]
        : []),
    ];
    return [
      {
        id: 'assets',
        title: isEn ? 'ASSETS' : 'THIẾT BỊ',
        accentColor: unifiedAccent,
        accentSoft: unifiedAccentSoft,
        badgeCount: summary.counts.borrowCount,
        hasUnreadSignal: summary.counts.borrowCount > 0,
        pinnedCount: 0,
        rootNodeId: 'assets:root',
        nodes: {
          'assets:root': {
            id: 'assets:root',
            title: isEn ? 'ASSETS' : 'THIẾT BỊ',
            items: assetsSectionItems,
          },
        },
      },
    ];
  }

  if (resolvedSection === 'borrow') {
    const borrowSectionItems: DrillMenuItem[] = [
      ...(canManageBorrow
        ? [
            {
              id: 'borrow:root:approve',
              label: 'Duyệt Mượn / Trả',
              icon: <History size={18} />,
              path: '/borrow-requests',
              rightBadge:
                summary.counts.borrowCount > 0 ? (
                  <CountPill
                    count={summary.counts.borrowCount}
                    tone="danger"
                    title="Đơn cần duyệt / mượn"
                  />
                ) : undefined,
            },
          ]
        : []),
      ...(canBorrow
        ? [
            {
              id: 'borrow:root:my-borrow',
              label: 'Phiếu mượn của tôi',
              icon: <History size={18} />,
              path: '/borrow-requests?scope=mine',
            },
          ]
        : []),
      {
        id: 'borrow:root:inventory',
        label: 'Xem Kho Thiết bị',
        icon: <Box size={18} />,
        path: '/assets',
      },
    ];
    return [
      {
        id: 'borrow',
        title: 'MƯỢN / TRẢ',
        accentColor: unifiedAccent,
        accentSoft: unifiedAccentSoft,
        badgeCount: summary.counts.borrowCount,
        hasUnreadSignal: summary.counts.borrowCount > 0,
        pinnedCount: 0,
        rootNodeId: 'borrow:root',
        nodes: {
          'borrow:root': {
            id: 'borrow:root',
            title: 'MƯỢN / TRẢ',
            items: borrowSectionItems,
          },
        },
      },
    ];
  }

  const isAdminRole = String(_role || '').trim().toLowerCase() === 'admin';

  if (resolvedSection === 'members') {
    const isEn = t('nav.overview') === 'Overview';
    const membersItems: DrillMenuItem[] = [
      {
        id: 'members:root:list',
        label: 'All People',
        icon: <Users size={18} />,
        path: '/members',
      },
      ...(isAdminRole
        ? [
            {
              id: 'members:root:org-chart',
              label: 'Org Chart',
              icon: <Network size={18} />,
              path: '/org-chart',
            },
          ]
        : []),
    ];
    return [
      {
        id: 'members',
        title: isEn ? 'MEMBERS' : 'THÀNH VIÊN',
        accentColor: unifiedAccent,
        accentSoft: unifiedAccentSoft,
        badgeCount: 0,
        hasUnreadSignal: false,
        pinnedCount: 0,
        rootNodeId: 'members:root',
        nodes: {
          'members:root': {
            id: 'members:root',
            title: isEn ? 'MEMBERS' : 'THÀNH VIÊN',
            items: membersItems,
          },
        },
      },
    ];
  }

  if (resolvedSection === 'chat') {
    return [];
  }

  if (resolvedSection === 'reports') {
    const isEn = t('nav.overview') === 'Overview';
    return [
      {
        id: 'reports',
        title: isEn ? 'REPORTS' : 'BÁO CÁO',
        accentColor: unifiedAccent,
        accentSoft: unifiedAccentSoft,
        badgeCount: 0,
        hasUnreadSignal: false,
        pinnedCount: 0,
        rootNodeId: 'reports:root',
        nodes: {
          'reports:root': {
            id: 'reports:root',
            title: isEn ? 'REPORTS' : 'BÁO CÁO',
            items: [
              {
                id: 'reports:root:overview',
                label: isEn ? 'Report Overview' : 'Tổng quan Báo cáo',
                icon: <BarChart2 size={18} />,
                path: '/reports',
              },
              ...(isAdminRole
                ? [
                    {
                      id: 'reports:root:comparison',
                      label: isEn ? 'Period Comparison' : 'So sánh kỳ',
                      icon: <TrendingUp size={18} />,
                      path: '/reports?view=comparison',
                    },
                    {
                      id: 'reports:root:builder',
                      label: isEn ? 'Chart Builder' : 'Tạo biểu đồ (Builder)',
                      icon: <SlidersHorizontal size={18} />,
                      path: '/reports?view=builder',
                    },
                  ]
                : []),
            ],
          },
        },
      },
    ];
  }

  return [
    {
      id: 'main',
      title: t('nav.main'),
      accentColor: unifiedAccent,
      accentSoft: unifiedAccentSoft,
      badgeCount: summary.counts.workflowCount,
      hasUnreadSignal: summary.counts.workflowCount > 0,
      pinnedCount: wfPinnedCount,
      rootNodeId: 'main:root',
      nodes: mainNodes,
    },
    {
      id: 'tasksProj',
      title: t('nav.tasksProj'),
      accentColor: unifiedAccent,
      accentSoft: unifiedAccentSoft,
      badgeCount: summary.counts.projectCount,
      hasUnreadSignal: summary.counts.projectCount > 0,
      pinnedCount: wfPinnedCount,
      rootNodeId: 'tp:root',
      nodes: tpNodes,
    },
    {
      id: 'assets',
      title: t('nav.assets'),
      accentColor: unifiedAccent,
      accentSoft: unifiedAccentSoft,
      badgeCount: summary.counts.borrowCount,
      hasUnreadSignal: false,
      pinnedCount: 0,
      rootNodeId: 'assets:root',
      nodes: assetNodes,
    },
    {
      id: 'teamRep',
      title: t('nav.teamRep'),
      accentColor: unifiedAccent,
      accentSoft: unifiedAccentSoft,
      badgeCount: 0,
      hasUnreadSignal: false,
      pinnedCount: 0,
      rootNodeId: 'tr:root',
      nodes: trNodes,
    },
  ];
}
