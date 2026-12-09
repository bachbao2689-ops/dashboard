import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  RefreshCw,
} from "../common/icons";
import { useUiStore } from "../../store/uiStore";

import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
} from '@dnd-kit/sortable';
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  Hash,
  Layers,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Pin,
  Plus,
  Search,
  Download,
  FileText,
  X,
} from '../common/icons';
import { PhucSinhLogoMotion } from '../common/PhucSinhLogoMotion';
import { Avatar } from '../common/Avatar';
import { ChatSidebarSection } from '../features/chat/ChatSidebarSection';
import { SidebarUniversalSearch } from './SidebarUniversalSearch';
import { useSidebarPinStore, type PinnedEntity } from '../../store/sidebarPinStore';
import { useVisibleSidebarPins } from '../../hooks/useVisibleSidebarPins';
import { cn } from '../common/KpiCard';
import { useTranslation } from '../../i18n/translations';
import { useSidebarTrackingData, type EnrichedSidebarTask } from '../../hooks/useSidebarTrackingData';
import { useNotificationCenter } from '../../hooks/useNotificationCenter';
import { useRememberedState } from '../../hooks/useRememberedState';
import { officialReadEnabled } from '../../services/officialReadOnly';
import { useWorkspaceDirectory } from '../../hooks/useWorkspaceData';
import { useChannels, useChatUnreadCounts, useDmLatest } from '../../services/chatBackend';
import { canSubmitAssetRequest, canViewTeamManagement, isAdmin, isAssetApprover, isGlobalManager } from '../../lib/roleScope';
import {
  buildSidebarGroups,
  type DrillMenuItem,
  type DrillNode,
  type SidebarGroupModel,
  type SidebarSectionKey,
} from './sidebarDrillTree';
import { useSidebarNotificationDismissStore } from '../../store/sidebarNotificationDismissStore';
import '../../styles/sidebar-drilldown.css';

const DEFAULT_SIDEBAR_WIDTH = 256;
const MIN_SIDEBAR_WIDTH = 236;
const MAX_SIDEBAR_WIDTH = 520;

interface StackEntry {
  nodeId: string;
  focusedIndex: number;
}

interface ActiveDragPayload {
  id: string;
  source: 'workspace-nav' | 'pinned-nav' | 'pinned-entity' | 'pinned-task';
  label: string;
  accentColor: string;
  navId?: string;
  entity?: PinnedEntity;
  taskId?: string;
}

/**
 * In-place Multi-level Drill-down Drawer anchored directly underneath its parent item.
 */
export const ButtonDrilldownDrawer: React.FC<{
  isOpen: boolean;
  rootDetailNodeId: string;
  nodes: Record<string, DrillNode>;
  onNavigate: (path: string) => void;
  onTogglePin: (taskId: string) => void;
  onItemCheck?: (item: DrillMenuItem) => void;
}> = ({ isOpen, rootDetailNodeId, nodes, onNavigate, onTogglePin: _onTogglePin, onItemCheck }) => {
  const { lang } = useUiStore();
  const [stack, setStack] = useState<StackEntry[]>([
    { nodeId: rootDetailNodeId, focusedIndex: 0 },
  ]);
  const [direction, setDirection] = useState<'forward' | 'backward' | null>(null);
  const [exitingNode, setExitingNode] = useState<DrillNode | null>(null);
  const [panelHeight, setPanelHeight] = useState<number>(0);

  const activePanelRef = useRef<HTMLDivElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLElement>>(new Map());
  const pendingFocusRef = useRef<number | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentEntry = stack[stack.length - 1] || {
    nodeId: rootDetailNodeId,
    focusedIndex: 0,
  };
  const currentNode = nodes[currentEntry.nodeId] || nodes[rootDetailNodeId];
  const isSubLevel = stack.length > 1;

  // Measure active panel height for Smooth Height Morphing
  useLayoutEffect(() => {
    const el = activePanelRef.current;
    if (!el) return;
    const updateHeight = () => {
      const nextH = el.offsetHeight;
      setPanelHeight(prev => (prev === nextH ? prev : nextH));
    };
    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [currentEntry.nodeId, isOpen, stack.length]);

  // Focus restoration when drilling forward or backward
  useEffect(() => {
    if (pendingFocusRef.current === null || !isOpen) return;
    const targetIdx = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const raf = requestAnimationFrame(() => {
      if (targetIdx === -1) {
        backBtnRef.current?.focus();
      } else {
        itemRefs.current.get(targetIdx)?.focus();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [stack, isOpen]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  const pushLevel = (targetNodeId: string, fromIndex: number) => {
    const nextNode = nodes[targetNodeId];
    if (!nextNode) return;
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    setExitingNode(currentNode);
    setDirection('forward');
    pendingFocusRef.current = 0;
    setStack(prev => {
      const updated = [...prev];
      if (updated.length > 0) {
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          focusedIndex: fromIndex,
        };
      }
      return [...updated, { nodeId: targetNodeId, focusedIndex: 0 }];
    });
    exitTimerRef.current = setTimeout(() => setExitingNode(null), 290);
  };

  const popLevel = () => {
    if (stack.length <= 1) return;
    const parentEntry = stack[stack.length - 2];
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    setExitingNode(currentNode);
    setDirection('backward');
    pendingFocusRef.current = parentEntry ? parentEntry.focusedIndex : 0;
    setStack(prev => (prev.length > 1 ? prev.slice(0, -1) : prev));
    exitTimerRef.current = setTimeout(() => setExitingNode(null), 290);
  };

  const setFocusedIndex = (idx: number) => {
    setStack(prev => {
      if (!prev.length) return prev;
      const next = [...prev];
      next[next.length - 1] = { ...next[next.length - 1], focusedIndex: idx };
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!currentNode) return;
    const items = currentNode.items;
    const minIdx = isSubLevel ? -1 : 0;
    const maxIdx = items.length - 1;
    const curIdx = currentEntry.focusedIndex;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = curIdx + 1 > maxIdx ? minIdx : curIdx + 1;
      setFocusedIndex(nextIdx);
      if (nextIdx === -1) backBtnRef.current?.focus();
      else itemRefs.current.get(nextIdx)?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = curIdx - 1 < minIdx ? maxIdx : curIdx - 1;
      setFocusedIndex(nextIdx);
      if (nextIdx === -1) backBtnRef.current?.focus();
      else itemRefs.current.get(nextIdx)?.focus();
    } else if (e.key === 'ArrowRight') {
      if (curIdx >= 0 && curIdx <= maxIdx) {
        const item = items[curIdx];
        if (item?.targetNodeId) {
          e.preventDefault();
          pushLevel(item.targetNodeId, curIdx);
        }
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
      if (isSubLevel) {
        e.preventDefault();
        popLevel();
      }
    }
  };

  if (!currentNode) return null;

  const renderLevelItems = (node: DrillNode, interactive: boolean) => {
    const showBackHeader = node.id !== rootDetailNodeId;

    return (
      <div className="space-y-1">
        {showBackHeader && (
          <div className={`grid items-center gap-1 ${node.headerPath ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)]'}`}>
            <button
              ref={interactive ? backBtnRef : undefined}
              type="button"
              tabIndex={interactive && isOpen ? 0 : -1}
              onFocus={() => interactive && setFocusedIndex(-1)}
              onClick={() => interactive && popLevel()}
              className="sb-back-row min-w-0"
            >
              <span className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 min-w-0">
                <ChevronLeft size={14} />
                <span className="truncate">{node.title}</span>
              </span>
              <span className="text-[10px] font-semibold opacity-70">{lang === 'en' ? 'Back' : 'Quay lại'}</span>
            </button>
            {node.headerPath && (
              <button
                type="button"
                tabIndex={-1}
                title={lang === 'en' ? 'Open this page' : 'Mở trang này'}
                aria-label={lang === 'en' ? 'Open this page' : 'Mở trang này'}
                onClick={() => {
                  if (interactive && node.headerPath) {
                    const firstItem = node.items[0];
                    if (onItemCheck && firstItem && (firstItem.entityKind || firstItem.pinTaskId)) {
                      onItemCheck(firstItem);
                    }
                    onNavigate(node.headerPath);
                  }
                }}
                className="p-1.5 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-500/15 transition-colors shrink-0 mb-1"
              >
                <ExternalLink size={13} />
              </button>
            )}
          </div>
        )}

        <ul className="space-y-1">
          {node.items.map((item: DrillMenuItem, idx: number) => {
            const hasChildren = Boolean(item.targetNodeId);
            return (
              <li key={item.id}>
                <div
                  ref={el => {
                    if (!interactive) return;
                    if (el) itemRefs.current.set(idx, el);
                    else itemRefs.current.delete(idx);
                  }}
                  role="button"
                  tabIndex={interactive && isOpen ? 0 : -1}
                  onFocus={() => interactive && setFocusedIndex(idx)}
                  onClick={() => {
                    if (!interactive) return;
                    if (onItemCheck && (item.entityKind || item.pinTaskId)) {
                      onItemCheck(item);
                    }
                    if (item.onAction) {
                      item.onAction();
                      return;
                    }
                    if (item.path) {
                      onNavigate(item.path);
                    } else if (hasChildren && item.targetNodeId) {
                      pushLevel(item.targetNodeId, idx);
                    }
                  }}
                  onKeyDown={e => {
                    if (!interactive) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (onItemCheck && (item.entityKind || item.pinTaskId)) {
                        onItemCheck(item);
                      }
                      if (item.onAction) {
                        item.onAction();
                        return;
                      }
                      if (hasChildren && item.targetNodeId && !item.path) {
                        pushLevel(item.targetNodeId, idx);
                      } else if (item.path) {
                        onNavigate(item.path);
                      } else if (hasChildren && item.targetNodeId) {
                        pushLevel(item.targetNodeId, idx);
                      }
                    }
                  }}
                  className={cn(
                    'sb-item-row select-none',
                    item.variant === 'danger' && 'is-danger',
                    item.variant === 'priority' && 'is-priority-task'
                  )}
                >
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 min-w-0">
                    <span className="mt-0.5">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 min-w-0">
                        <span className="truncate font-semibold leading-tight">
                          {item.label}
                        </span>
                        {item.inlineBadge}
                      </div>
                      {item.sublabel && (
                        <p className="truncate text-[11px] text-gray-500 dark:text-slate-400 mt-0.5 leading-tight">
                          {item.sublabel}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-flow-col auto-cols-max items-center gap-1">
                    {item.rightBadge}
                    {hasChildren && (
                      <button
                        type="button"
                        tabIndex={-1}
                        title={`Xem chi tiết ${item.label}`}
                        aria-label={`Xem chi tiết ${item.label}`}
                        onClick={e => {
                          e.stopPropagation();
                          if (interactive && item.targetNodeId) {
                            pushLevel(item.targetNodeId, idx);
                          }
                        }}
                        className="sb-drill-trigger"
                      >
                        <ChevronRight size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      style={{ '--drill-h': isOpen ? `${panelHeight}px` : '0px' } as React.CSSProperties}
      className={cn('sb-drill-viewport h-[var(--drill-h)]', !isOpen && 'is-collapsed')}
    >
      <div className="sb-drill-stage">
        {exitingNode && (
          <div
            aria-hidden="true"
            className={cn(
              'sb-drill-panel-exit',
              direction === 'forward' ? 'anim-forward-out' : 'anim-backward-out'
            )}
          >
            {renderLevelItems(exitingNode, false)}
          </div>
        )}
        <div
          ref={activePanelRef}
          className={cn(
            'sb-drill-panel',
            direction === 'forward' && 'anim-forward-in',
            direction === 'backward' && 'anim-backward-in'
          )}
        >
          {renderLevelItems(currentNode, true)}
        </div>
      </div>
    </div>
  );
};

/**
 * Sortable Pinned Pill Item inside the top "Pinned" zone (Brief: UX_UI pin hover custom.docx)
 */
/**
 * Draggable Child Item inside the Tree Accordion ("Workspaces" zone)
 */
const TreeAccordionChildRow: React.FC<{
  item: DrillMenuItem;
  group: SidebarGroupModel;
  active: boolean;
  isHovered: boolean;
  isNavPinned: boolean;
  hasDrill: boolean;
  isDropdownOpen: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onNavigate: (path: string) => void;
  onToggleItemDropdown: (itemId: string) => void;
  onToggleNavPin: (item: DrillMenuItem, group: SidebarGroupModel) => void;
  onToggleTaskPin: (taskId: string) => void;
  onItemCheck?: (item: DrillMenuItem) => void;
}> = ({
  item,
  group,
  active,
  isNavPinned: _isNavPinned,
  hasDrill,
  isDropdownOpen,
  onMouseEnter,
  onMouseLeave,
  onNavigate,
  onToggleItemDropdown,
  onToggleNavPin: _onToggleNavPin,
  onToggleTaskPin,
  onItemCheck,
}) => {
  const dragId = `workspace-nav:${item.id}`;
  const dragPayload = useMemo<ActiveDragPayload>(
    () => ({
      id: dragId,
      source: 'workspace-nav',
      label: item.label,
      accentColor: group.accentColor,
      navId: item.id,
    }),
    [dragId, item.label, item.id, group.accentColor]
  );

  const { setNodeRef, isDragging } = useDraggable({
    id: dragId,
    data: dragPayload,
    disabled: true,
  });

  const subNode = hasDrill && item.targetNodeId ? group.nodes[item.targetNodeId] : undefined;
  const subItemCount = subNode ? subNode.items.filter(it => !it.id.endsWith(':empty')).length : 0;

  return (
    <li className="group/child">
      <div
        ref={setNodeRef}
        data-tree-item-id={item.id}
        role="button"
        tabIndex={0}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={() => {
          if (item.path) onNavigate(item.path);
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (item.path) onNavigate(item.path);
          }
        }}
        className={cn(
          'sidebar-link sb-root-row grid grid-cols-[minmax(0,1fr)_auto] items-center px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-300 cursor-pointer select-none border border-transparent',
          isDragging && 'opacity-40',
          hasDrill && 'has-drill',
          isDropdownOpen && 'is-dropdown-open',
          active ? 'sidebar-link-active font-semibold' : 'sidebar-link-idle'
        )}
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 min-w-0">
          <span className="inline-grid place-items-center">
            {item.icon}
          </span>
          <span className="truncate">{item.label}</span>
          {item.inlineBadge}
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-1 ml-1">
          {item.rightBadge}

          {/* Clean compact pill trigger for multi-level sub-drawer */}
          {hasDrill && (subItemCount > 0 || isDropdownOpen) && (
            <button
              type="button"
              aria-expanded={isDropdownOpen}
              title={
                isDropdownOpen
                  ? `Thu gọn thông báo ${item.label}`
                  : `Mở thông báo ${item.label} (${subItemCount})`
              }
              aria-label={
                isDropdownOpen
                  ? `Thu gọn thông báo ${item.label}`
                  : `Mở thông báo ${item.label}`
              }
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation();
                onToggleItemDropdown(item.id);
              }}
              className={cn('sb-subdrawer-pill-btn', isDropdownOpen && 'is-open')}
            >
              <span>{subItemCount}</span>
            </button>
          )}
        </div>
      </div>

      {hasDrill && item.targetNodeId && (
        <ButtonDrilldownDrawer
          isOpen={isDropdownOpen}
          rootDetailNodeId={item.targetNodeId}
          nodes={group.nodes}
          onNavigate={onNavigate}
          onTogglePin={onToggleTaskPin}
          onItemCheck={onItemCheck}
        />
      )}
    </li>
  );
};

/**
 * Single-Expand Tree Accordion Group with Dynamic SVG Branch (Unified Brand Theme)
 */
const SidebarTreeGroupSection: React.FC<{
  group: SidebarGroupModel;
  isOpen: boolean;
  onSelectGroup: (group: SidebarGroupModel) => void;
  currentPath: string;
  currentSearch: string;
  openDropdownItemId: string | null;
  onToggleItemDropdown: (itemId: string) => void;
  onNavigate: (path: string) => void;
  pinnedNavIds: string[];
  onToggleNavPin: (item: DrillMenuItem, group: SidebarGroupModel) => void;
  onToggleTaskPin: (taskId: string) => void;
  onItemCheck?: (item: DrillMenuItem) => void;
}> = ({
  group,
  isOpen,
  onSelectGroup,
  currentPath,
  currentSearch,
  openDropdownItemId,
  onToggleItemDropdown,
  onNavigate,
  pinnedNavIds,
  onToggleNavPin,
  onToggleTaskPin,
  onItemCheck,
}) => {
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [childCenters, setChildCenters] = useState<Record<string, number>>({});
  const childrenWrapRef = useRef<HTMLDivElement | null>(null);

  const rootNode = group.nodes[group.rootNodeId];
  const items = rootNode?.items ?? [];

  const isRouteActive = useCallback(
    (itemPath?: string) => {
      if (!itemPath) return false;
      const [basePath, query] = itemPath.split('?');
      if (currentPath !== basePath) return false;
      if (!query) return true;
      return currentSearch.includes(query);
    },
    [currentPath, currentSearch]
  );

  const measureChildCenters = useCallback(() => {
    const wrap = childrenWrapRef.current;
    if (!wrap) return;
    const wrapRect = wrap.getBoundingClientRect();
    const next: Record<string, number> = {};
    const rows = wrap.querySelectorAll<HTMLElement>('[data-tree-item-id]');
    rows.forEach(rowEl => {
      const id = rowEl.getAttribute('data-tree-item-id');
      if (!id) return;
      const rowRect = rowEl.getBoundingClientRect();
      next[id] = Math.round(rowRect.top - wrapRect.top + rowRect.height / 2);
    });
    setChildCenters(prev => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every(k => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    measureChildCenters();
    const wrap = childrenWrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measureChildCenters());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [isOpen, items.length, openDropdownItemId, measureChildCenters]);

  if (!rootNode || items.length === 0) return null;

  const activeItem = items.find(it => isRouteActive(it.path)) || items[0];
  const targetItemId = hoveredItemId || activeItem?.id;
  const targetY = targetItemId ? childCenters[targetItemId] : undefined;
  const allYs = items
    .map(it => childCenters[it.id])
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const maxY = allYs.length > 0 ? Math.max(...allYs) : 0;

  const isFlatWorkGroup = group.id === 'work';

  return (
    <div className={cn('transition-all duration-200', isFlatWorkGroup ? 'mb-1' : isOpen ? 'mb-3' : 'mb-1')}>
      {/* Parent Group Header: flat unboxed label for Work, accordion trigger for legacy groups */}
      {isFlatWorkGroup ? (
        <div className="sb-work-section-label">
          <span className="truncate">{group.title}</span>
        </div>
      ) : (
        <button
          type="button"
          data-tree-group-id={group.id}
          onClick={() => onSelectGroup(group)}
          aria-expanded={isOpen}
          className={cn('sb-group-header', isOpen && 'is-open')}
        >
          <span className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
            <span className="truncate">{group.title}</span>
            {group.hasUnreadSignal && (
              <span
                title="Có nhắc tên / bình luận mới"
                className="relative inline-grid place-items-center"
              >
                <MessageSquare size={11.5} className="text-blue-500" />
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-red-500 rounded-full" />
              </span>
            )}
          </span>

          {group.badgeCount > 0 && (
            <span className="sb-group-badge px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none">
              {group.badgeCount > 99 ? '99+' : group.badgeCount}
            </span>
          )}
        </button>
      )}

      {/* Collapsible Children Container */}
      <div
        className={cn(
          'sb-group-body',
          isFlatWorkGroup || isOpen ? 'max-h-[1800px]' : 'max-h-0 is-collapsed'
        )}
      >
        <div
          ref={childrenWrapRef}
          className={isFlatWorkGroup ? 'sb-work-flat-list' : 'sb-tree-children-wrap'}
        >
          {/* Dynamic SVG Tree Branch Overlay (legacy groups only) */}
          {!isFlatWorkGroup && maxY > 0 && (
            <svg className="sb-tree-svg-overlay" aria-hidden="true">
              {/* Passive background trunk & branches */}
              <path
                d={`M 7 0 L 7 ${Math.max(0, maxY - 8)}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinecap="round"
                className="text-blue-200/80 dark:text-slate-700/80"
              />
              {allYs.map((y, idx) => (
                <path
                  key={idx}
                  d={`M 7 ${Math.max(0, y - 8)} Q 7 ${y} 15 ${y} L 18 ${y}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  className="text-blue-200/80 dark:text-slate-700/80"
                />
              ))}

              {/* Active / Hovered Animated Brand-Themed Branch Path */}
              {typeof targetY === 'number' && targetY > 0 && (
                <path
                  d={`M 7 0 L 7 ${Math.max(0, targetY - 8)} Q 7 ${targetY} 15 ${targetY} L 18 ${targetY}`}
                  fill="none"
                  strokeWidth={2}
                  strokeLinecap="round"
                  className="sb-tree-active-path"
                />
              )}
            </svg>
          )}

          <ul className={isFlatWorkGroup ? 'space-y-1' : 'space-y-1.5'}>
            {items.map(item => {
              const active = isRouteActive(item.path);
              const hasDrill = Boolean(item.targetNodeId && group.nodes[item.targetNodeId]);
              const isDropdownOpen = hasDrill && openDropdownItemId === item.id;
              const isNavPinned = pinnedNavIds.includes(item.id);

              return (
                <React.Fragment key={item.id}>
                  <TreeAccordionChildRow
                    item={item}
                    group={group}
                    active={active}
                    isHovered={hoveredItemId === item.id}
                    isNavPinned={isNavPinned}
                    hasDrill={hasDrill}
                    isDropdownOpen={isDropdownOpen}
                    onMouseEnter={() => setHoveredItemId(item.id)}
                    onMouseLeave={() =>
                      setHoveredItemId(prev => (prev === item.id ? null : prev))
                    }
                    onNavigate={onNavigate}
                    onToggleItemDropdown={onToggleItemDropdown}
                    onToggleNavPin={onToggleNavPin}
                    onToggleTaskPin={onToggleTaskPin}
                    onItemCheck={onItemCheck}
                  />
                  {isFlatWorkGroup && item.id === 'work:root:inbox' && (
                    <li className="sb-work-divider" role="separator" aria-hidden="true" />
                  )}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
};

export const Sidebar: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { isSidebarCollapsed, toggleSidebarCollapsed, lang } = useUiStore();
  const { data: directoryData } = useWorkspaceDirectory();
  const showCollapsedChat = isSidebarCollapsed && location.pathname.startsWith('/chat');
  const chatChannels = useChannels(showCollapsedChat);
  const chatUnreadCounts = useChatUnreadCounts(showCollapsedChat);
  const dmLatest = useDmLatest(showCollapsedChat);
  const activeChatChannelId = useMemo(
    () => new URLSearchParams(location.search).get('channel') || '',
    [location.search]
  );
  const activeChatDmId = useMemo(
    () => new URLSearchParams(location.search).get('dm') || '',
    [location.search]
  );
  const collapsedDmUsers = useMemo(() => {
    const users = directoryData?.users || [];
    return users
      .filter((u) => u.is_active !== false && (dmLatest[`dm:${u.id}`] || []).length > 0)
      .sort((a, b) => {
        const aLatest = dmLatest[`dm:${a.id}`]?.[0]?.createdAt || '';
        const bLatest = dmLatest[`dm:${b.id}`]?.[0]?.createdAt || '';
        return bLatest.localeCompare(aLatest);
      });
  }, [directoryData?.users, dmLatest]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isExpandedSearchOpen, setIsExpandedSearchOpen] = useState(false);
  const [showCollapsedSearch, setShowCollapsedSearch] = useState(false);
  const expandedSearchContainerRef = useRef<HTMLDivElement>(null);
  const expandedSearchInputRef = useRef<HTMLInputElement>(null);
  const collapsedSearchPanelRef = useRef<HTMLDivElement>(null);
  const collapsedSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOpenSearch = () => {
      if (isSidebarCollapsed) {
        setShowCollapsedSearch(true);
        requestAnimationFrame(() => collapsedSearchInputRef.current?.focus());
      } else {
        setIsExpandedSearchOpen(true);
        requestAnimationFrame(() => expandedSearchInputRef.current?.focus());
      }
    };
    window.addEventListener('kcoffee:open-universal-search', onOpenSearch);
    return () => window.removeEventListener('kcoffee:open-universal-search', onOpenSearch);
  }, [isSidebarCollapsed]);

  useEffect(() => {
    if (!isExpandedSearchOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (expandedSearchContainerRef.current && !expandedSearchContainerRef.current.contains(target)) {
        const portal = document.querySelector('[data-universal-search-portal="true"]');
        if (portal && portal.contains(target)) return;
        setIsExpandedSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExpandedSearchOpen]);

  useEffect(() => {
    if (!showCollapsedSearch) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (collapsedSearchPanelRef.current && !collapsedSearchPanelRef.current.contains(target)) {
        const portal = document.querySelector('[data-universal-search-portal="true"]');
        if (portal && portal.contains(target)) return;
        setShowCollapsedSearch(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowCollapsedSearch(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCollapsedSearch]);

  const showTooltip = (_text: string, _e: React.MouseEvent<HTMLElement>) => {};
  const hideTooltip = () => {};

  const { profile, enrichedTasks, enrichedTracks, summary, togglePin } =
    useSidebarTrackingData();
  const { unread: inboxUnread } = useNotificationCenter();

  const [sidebarWidth, setSidebarWidth] = useRememberedState<number>(
    'layout.sidebar_width',
    DEFAULT_SIDEBAR_WIDTH
  );
  const [resizing, setResizing] = useState(false);
  const [openDropdownItemId, setOpenDropdownItemId] = useState<string | null>(null);
  const [pinToastMessage, setPinToastMessage] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragPayload | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pinnedEntities = useVisibleSidebarPins();
  const toggleEntityPin = useSidebarPinStore(s => s.toggleEntityPin);
  const reorderPinnedEntities = useSidebarPinStore(s => s.reorderPinnedEntities);
  const pinnedNavIds = useSidebarPinStore(s => s.pinnedNavIds);
  const toggleNavPinStore = useSidebarPinStore(s => s.toggleNavPin);
  const reorderPinnedNavs = useSidebarPinStore(s => s.reorderPinnedNavs);
  const pinnedTaskIds = useSidebarPinStore(s => s.pinnedIds);
  const reorderPinnedTasks = useSidebarPinStore(s => s.reorderPinnedTasks);

  const pinnedTaskItems = useMemo(() => {
    const byId = new Map<string, EnrichedSidebarTask>();
    enrichedTasks.forEach(task => {
      if (task.isPinned) byId.set(task.id, task);
    });
    const ordered: EnrichedSidebarTask[] = [];
    pinnedTaskIds.forEach(id => {
      const match = byId.get(id);
      if (match) {
        ordered.push(match);
        byId.delete(id);
      }
    });
    byId.forEach(task => ordered.push(task));
    return ordered;
  }, [enrichedTasks, pinnedTaskIds]);

  const showPinToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setPinToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setPinToastMessage(null);
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleToggleItemDropdown = useCallback((itemId: string) => {
    setOpenDropdownItemId(prev => (prev === itemId ? null : itemId));
  }, []);

  // Sync --sidebar-width CSS variable to html element so layout wrapper scales smoothly
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const width =
      Number.isFinite(sidebarWidth) &&
      sidebarWidth >= MIN_SIDEBAR_WIDTH &&
      sidebarWidth <= MAX_SIDEBAR_WIDTH
        ? sidebarWidth
        : DEFAULT_SIDEBAR_WIDTH;
    document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
  }, [sidebarWidth]);

  const currentDragWidthRef = useRef<number>(DEFAULT_SIDEBAR_WIDTH);

  // Drag resize handler (only active when Sidebar is expanded; collapse/expand is toggle-button only):
  useEffect(() => {
    if (!resizing || isSidebarCollapsed) {
      document.documentElement.removeAttribute('data-sidebar-resizing');
      return;
    }
    document.documentElement.setAttribute('data-sidebar-resizing', 'true');
    const handleMouseMove = (event: MouseEvent) => {
      const next = Math.round(event.clientX);
      const clamped = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, next));
      currentDragWidthRef.current = clamped;
      document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
    };
    const handleMouseUp = () => {
      setResizing(false);
      document.documentElement.removeAttribute('data-sidebar-resizing');
      const resolvedWidth = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, currentDragWidthRef.current)
      );
      document.documentElement.style.setProperty('--sidebar-width', `${resolvedWidth}px`);
      setSidebarWidth(resolvedWidth);
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.documentElement.removeAttribute('data-sidebar-resizing');
    };
  }, [resizing, isSidebarCollapsed, setSidebarWidth]);

  const role = profile?.role || 'member';
  const isLeader = canViewTeamManagement(profile);
  const canManageBorrow = isAssetApprover(profile);
  const canBorrow = canSubmitAssetRequest(profile);

  const { syncOwner: syncDismissOwner, isDismissed, dismissEntity } = useSidebarNotificationDismissStore();

  useEffect(() => {
    syncDismissOwner(profile?.id);
  }, [profile?.id, syncDismissOwner]);

  const handleItemCheck = useCallback(
    (item: DrillMenuItem) => {
      const kind = item.entityKind;
      const id = item.entityId || item.pinTaskId;
      if (kind && id) {
        dismissEntity(kind, id);
      } else if (item.pinTaskId) {
        dismissEntity('task', item.pinTaskId);
      }
    },
    [dismissEntity]
  );

  const activeSection: SidebarSectionKey = useMemo(() => {
    if (location.pathname.startsWith('/chat')) {
      return 'chat';
    }
    if (location.pathname.startsWith('/assets') || location.pathname.startsWith('/borrow-requests')) {
      return 'assets';
    }
    if (
      location.pathname.startsWith('/my-tasks') ||
      location.pathname.startsWith('/team') ||
      location.pathname.startsWith('/members') ||
      location.pathname.startsWith('/org-chart')
    ) {
      return 'members';
    }
    if (location.pathname.startsWith('/reports')) {
      return 'reports';
    }
    return 'work';
  }, [location.pathname]);

  const canAddAsset = isAdmin(profile) || isGlobalManager(profile) || isAssetApprover(profile);

  const handleReportExport = (format: 'pdf' | 'csv' | 'png') => {
    if (!location.pathname.startsWith('/reports')) {
      navigate('/reports');
      requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent('kcoffee:report-export', { detail: { format } }));
      });
    } else {
      window.dispatchEvent(new CustomEvent('kcoffee:report-export', { detail: { format } }));
    }
  };

  const [workProjectsOpen, setWorkProjectsOpen] = useState(true);
  const [workCampaignsOpen, setWorkCampaignsOpen] = useState(true);
  const [workPinnedTasksOpen, setWorkPinnedTasksOpen] = useState(true);
  const [workEntityMenu, setWorkEntityMenu] = useState<{
    key: string;
    top: number;
    left: number;
    kind: 'project' | 'campaign';
    id: string;
    name: string;
    href: string;
    isPinned: boolean;
  } | null>(null);
  const workEntityMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!workEntityMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (workEntityMenuRef.current && !workEntityMenuRef.current.contains(e.target as Node)) {
        setWorkEntityMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWorkEntityMenu(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [workEntityMenu]);

  const pinnedProjectOrder = useMemo(() => {
    const map = new Map<string, number>();
    pinnedEntities.forEach((e, idx) => {
      if (e.kind === 'project') map.set(String(e.id), idx);
    });
    return map;
  }, [pinnedEntities]);

  const pinnedCampaignOrder = useMemo(() => {
    const map = new Map<string, number>();
    pinnedEntities.forEach((e, idx) => {
      if (e.kind === 'campaign') map.set(String(e.id), idx);
    });
    return map;
  }, [pinnedEntities]);

  const projectTracks = useMemo(() => {
    const list = enrichedTracks.filter(tr => tr.kind === 'project');
    return [...list].sort((a, b) => {
      const ia = pinnedProjectOrder.get(String(a.track.entity_id));
      const ib = pinnedProjectOrder.get(String(b.track.entity_id));
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return 0;
    });
  }, [enrichedTracks, pinnedProjectOrder]);

  const campaignTracks = useMemo(() => {
    const list = enrichedTracks.filter(tr => tr.kind === 'campaign');
    return [...list].sort((a, b) => {
      const ia = pinnedCampaignOrder.get(String(a.track.entity_id));
      const ib = pinnedCampaignOrder.get(String(b.track.entity_id));
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return 0;
    });
  }, [enrichedTracks, pinnedCampaignOrder]);

  const activeProjectId = useMemo(() => {
    if (location.pathname !== '/projects') return null;
    return new URLSearchParams(location.search).get('project');
  }, [location.pathname, location.search]);

  const activeCampaignId = useMemo(() => {
    if (location.pathname !== '/projects') return null;
    return new URLSearchParams(location.search).get('campaign');
  }, [location.pathname, location.search]);

  const groups = useMemo(
    () =>
      buildSidebarGroups({
        t,
        role,
        isLeader,
        canManageBorrow,
        canBorrow,
        enrichedTasks,
        enrichedTracks,
        summary,
        togglePin,
        includeProfileInTree: false,
        activeSection,
        inboxUnread,
        isDismissed,
        canAddAsset,
      }),
    [t, role, isLeader, canManageBorrow, canBorrow, enrichedTasks, enrichedTracks, summary, togglePin, activeSection, inboxUnread, isDismissed, canAddAsset]
  );

  // Lookup map of all root nav items across groups for Pinned Nav shortcuts
  const navLookup = useMemo(() => {
    const map = new Map<string, { item: DrillMenuItem; group: SidebarGroupModel }>();
    groups.forEach(group => {
      const root = group.nodes[group.rootNodeId];
      root?.items.forEach(item => {
        if (item.id !== 'tp:root:profile') {
          map.set(item.id, { item, group });
        }
      });
    });
    return map;
  }, [groups]);

  // Single-Expand Accordion State (Brief: UI_UX sidebar.docx)
  const findGroupForRoute = useCallback(
    (pathname: string, search: string): string | null => {
      if (pathname === '/my-tasks') return null;
      for (const group of groups) {
        const root = group.nodes[group.rootNodeId];
        if (!root) continue;
        for (const item of root.items) {
          if (!item.path) continue;
          const [basePath, query] = item.path.split('?');
          if (pathname === basePath && (!query || search.includes(query))) {
            return group.id;
          }
        }
      }
      return groups[0]?.id || 'work';
    },
    [groups]
  );

  const ALL_GROUP_IDS = useMemo(() => ['work', 'assets', 'borrow', 'members', 'reports'], []);
  const [openGroupIds, setOpenGroupIds] = useRememberedState<string[]>(
    'sidebar_open_groups',
    ALL_GROUP_IDS
  );
  const [activeGroupId, setActiveGroupId] = useState<string>(
    () => findGroupForRoute(location.pathname, location.search) || groups[0]?.id || 'work'
  );

  // Ensure active section group is expanded when switching Rail sections
  useEffect(() => {
    const currentGroupId = groups[0]?.id;
    if (currentGroupId && !openGroupIds.includes(currentGroupId)) {
      setOpenGroupIds(prev => (prev.includes(currentGroupId) ? prev : [currentGroupId, ...prev]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]);

  // Keep active group indicator and accordion synced ONLY when route actually changes
  const lastPathnameRef = useRef(location.pathname);
  useEffect(() => {
    const isRouteChange = lastPathnameRef.current !== location.pathname;
    if (isRouteChange) {
      lastPathnameRef.current = location.pathname;
      const matched = findGroupForRoute(location.pathname, location.search);
      if (matched) {
        setActiveGroupId(matched);
        setOpenGroupIds(prev => (prev.includes(matched) ? prev : [...prev, matched]));
      }
    }
  }, [location.pathname, location.search, findGroupForRoute, setOpenGroupIds]);

  // Measure active group header position for the Left Spine Active Indicator Bar
  const accordionRootRef = useRef<HTMLDivElement | null>(null);
  const collapsedNavItems = useMemo(() => {
    const list: Array<{ id: string; label: string; icon: React.ReactNode; path: string }> = [];
    const seenPaths = new Set<string>();
    groups.forEach(g => {
      const rootNode = g.nodes[g.rootNodeId];
      if (rootNode?.items) {
        rootNode.items.forEach(it => {
          if (it.path && !seenPaths.has(it.path)) {
            seenPaths.add(it.path);
            list.push({
              id: it.id,
              label: it.label,
              icon: it.icon,
              path: it.path,
            });
          }
        });
      }
    });
    list.push({
      id: 'software-update',
      label: 'Software Update',
      icon: <RefreshCw size={15} />,
      path: '/software-update',
    });
    return list;
  }, [groups]);

  const [spineIndicator, setSpineIndicator] = useState<{
    top: number;
    height: number;
  }>({ top: 6, height: 22 });

  const updateSpineIndicator = useCallback(() => {
    const rootEl = accordionRootRef.current;
    const activeGroup = groups.find(g => g.id === activeGroupId) || groups[0];
    if (!rootEl || !activeGroup) return;
    const headerEl = rootEl.querySelector<HTMLElement>(
      `[data-tree-group-id="${activeGroup.id}"]`
    );
    if (!headerEl) return;
    const rootRect = rootEl.getBoundingClientRect();
    const headerRect = headerEl.getBoundingClientRect();
    const nextTop = Math.max(4, Math.round(headerRect.top - rootRect.top + 5));
    const nextHeight = Math.max(18, Math.round(headerRect.height - 10));

    setSpineIndicator(prev => {
      if (prev.top === nextTop && prev.height === nextHeight) {
        return prev;
      }
      return { top: nextTop, height: nextHeight };
    });
  }, [activeGroupId, groups]);

  useLayoutEffect(() => {
    updateSpineIndicator();
    const timer = setTimeout(updateSpineIndicator, 330);
    return () => clearTimeout(timer);
  }, [activeGroupId, openGroupIds, openDropdownItemId, updateSpineIndicator]);

  // ========================================================
  // SLIDING PILL INDICATOR (ACTIVE & HOVER)
  // Continuous fluid motion across navigation items (09/11/2026)
  // ========================================================
  const expandedNavSurfaceRef = useRef<HTMLDivElement | null>(null);
  const [expandedActivePill, setExpandedActivePill] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, visible: false });
  const [isExpandedInstant, setIsExpandedInstant] = useState(true);
  const hasExpandedInitRef = useRef(false);

  const [expandedHoverPill, setExpandedHoverPill] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, visible: false });
  const [isExpandedHoverInstant, setIsExpandedHoverInstant] = useState(true);
  const hadExpandedHoverRef = useRef(false);

  // Collapsed Sidebar sliding pill
  const collapsedNavSurfaceRef = useRef<HTMLDivElement | null>(null);
  const [collapsedActivePill, setCollapsedActivePill] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, visible: false });
  const [isCollapsedInstant, setIsCollapsedInstant] = useState(true);
  const hasCollapsedInitRef = useRef(false);

  const [collapsedHoverPill, setCollapsedHoverPill] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ x: 0, y: 0, width: 0, height: 0, visible: false });
  const [isCollapsedHoverInstant, setIsCollapsedHoverInstant] = useState(true);
  const hadCollapsedHoverRef = useRef(false);

  const updateExpandedPill = useCallback(() => {
    const container = expandedNavSurfaceRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('.sidebar-link-active');
    if (!activeEl) {
      setExpandedActivePill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = activeEl.getBoundingClientRect();

    if (targetRect.width === 0 || targetRect.height === 0) {
      setExpandedActivePill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const x = Math.round(targetRect.left - containerRect.left);
    const y = Math.round(targetRect.top - containerRect.top);
    const width = Math.round(targetRect.width);
    const height = Math.round(targetRect.height);

    if (!hasExpandedInitRef.current) {
      hasExpandedInitRef.current = true;
      setIsExpandedInstant(prev => (prev ? prev : true));
      setExpandedActivePill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
      requestAnimationFrame(() => {
        setIsExpandedInstant(prev => (prev ? false : prev));
      });
    } else {
      setIsExpandedInstant(prev => (prev ? false : prev));
      setExpandedActivePill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
    }
  }, []);

  const updateCollapsedPill = useCallback(() => {
    const container = collapsedNavSurfaceRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('.sidebar-link-active');
    if (!activeEl) {
      setCollapsedActivePill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = activeEl.getBoundingClientRect();

    if (targetRect.width === 0 || targetRect.height === 0) {
      setCollapsedActivePill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const x = Math.round(targetRect.left - containerRect.left);
    const y = Math.round(targetRect.top - containerRect.top);
    const width = Math.round(targetRect.width);
    const height = Math.round(targetRect.height);

    if (!hasCollapsedInitRef.current) {
      hasCollapsedInitRef.current = true;
      setIsCollapsedInstant(prev => (prev ? prev : true));
      setCollapsedActivePill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
      requestAnimationFrame(() => {
        setIsCollapsedInstant(prev => (prev ? false : prev));
      });
    } else {
      setIsCollapsedInstant(prev => (prev ? false : prev));
      setCollapsedActivePill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
    }
  }, []);

  const handleExpandedPointerOver = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('.sidebar-link-idle, .sb-root-row:not(.sidebar-link-active)');
    const container = expandedNavSurfaceRef.current;
    if (!target || !container || target.classList.contains('sidebar-link-active')) {
      setExpandedHoverPill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();

    const x = Math.round(targetRect.left - containerRect.left);
    const y = Math.round(targetRect.top - containerRect.top);
    const width = Math.round(targetRect.width);
    const height = Math.round(targetRect.height);

    if (!hadExpandedHoverRef.current) {
      setIsExpandedHoverInstant(prev => (prev ? prev : true));
      hadExpandedHoverRef.current = true;
      setExpandedHoverPill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
      requestAnimationFrame(() => {
        setIsExpandedHoverInstant(prev => (prev ? false : prev));
      });
    } else {
      setIsExpandedHoverInstant(prev => (prev ? false : prev));
      setExpandedHoverPill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
    }
  }, []);

  const handleExpandedPointerLeave = useCallback(() => {
    hadExpandedHoverRef.current = false;
    setIsExpandedHoverInstant(prev => (prev ? prev : true));
    setExpandedHoverPill(prev => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const handleCollapsedPointerOver = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('.sidebar-link-idle');
    const container = collapsedNavSurfaceRef.current;
    if (!target || !container || target.classList.contains('sidebar-link-active')) {
      setCollapsedHoverPill(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();

    const x = Math.round(targetRect.left - containerRect.left);
    const y = Math.round(targetRect.top - containerRect.top);
    const width = Math.round(targetRect.width);
    const height = Math.round(targetRect.height);

    if (!hadCollapsedHoverRef.current) {
      setIsCollapsedHoverInstant(prev => (prev ? prev : true));
      hadCollapsedHoverRef.current = true;
      setCollapsedHoverPill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
      requestAnimationFrame(() => {
        setIsCollapsedHoverInstant(prev => (prev ? false : prev));
      });
    } else {
      setIsCollapsedHoverInstant(prev => (prev ? false : prev));
      setCollapsedHoverPill(prev =>
        prev.visible && prev.x === x && prev.y === y && prev.width === width && prev.height === height
          ? prev
          : { x, y, width, height, visible: true }
      );
    }
  }, []);

  const handleCollapsedPointerLeave = useCallback(() => {
    hadCollapsedHoverRef.current = false;
    setIsCollapsedHoverInstant(prev => (prev ? prev : true));
    setCollapsedHoverPill(prev => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  useEffect(() => {
    hasExpandedInitRef.current = false;
    hasCollapsedInitRef.current = false;
    setIsExpandedInstant(true);
    setIsCollapsedInstant(true);
  }, [isSidebarCollapsed]);

  const openGroupsKey = openGroupIds.join(',');
  const pinnedNavKey = pinnedNavIds.join(',');
  const pinnedEntitiesCount = pinnedEntities.length;
  const pinnedTaskCount = pinnedTaskItems.length;

  // Measure Expanded Active Pill on navigation, route, accordion or pin changes
  useLayoutEffect(() => {
    if (isSidebarCollapsed) return;

    updateExpandedPill();

    const animId = requestAnimationFrame(() => {
      updateExpandedPill();
    });

    const container = expandedNavSurfaceRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(animId);
    }

    let roFrame: number | null = null;
    const ro = new ResizeObserver(() => {
      if (roFrame !== null) cancelAnimationFrame(roFrame);
      roFrame = requestAnimationFrame(() => {
        updateExpandedPill();
      });
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      if (roFrame !== null) cancelAnimationFrame(roFrame);
      ro.disconnect();
    };
  }, [
    isSidebarCollapsed,
    location.pathname,
    location.search,
    openGroupsKey,
    openDropdownItemId,
    pinnedNavKey,
    pinnedEntitiesCount,
    pinnedTaskCount,
    updateExpandedPill,
  ]);

  // Handle accordion animation smoothly by tracking RAF for ~360ms
  useEffect(() => {
    if (isSidebarCollapsed) return;
    let start: number | null = null;
    let frameId: number;

    const animate = (time: number) => {
      if (start === null) start = time;
      updateExpandedPill();
      if (time - start < 360) {
        frameId = requestAnimationFrame(animate);
      }
    };

    const handlePillSync = () => {
      updateExpandedPill();
      requestAnimationFrame(() => updateExpandedPill());
    };
    window.addEventListener('sidebar:pill-sync', handlePillSync);
    frameId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('sidebar:pill-sync', handlePillSync);
    };
  }, [openGroupsKey, isSidebarCollapsed, updateExpandedPill]);

  // Measure Collapsed Active Pill on navigation or pin changes
  useLayoutEffect(() => {
    if (!isSidebarCollapsed) return;

    updateCollapsedPill();

    const animId = requestAnimationFrame(() => {
      updateCollapsedPill();
    });

    const container = collapsedNavSurfaceRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(animId);
    }

    let roFrame: number | null = null;
    const ro = new ResizeObserver(() => {
      if (roFrame !== null) cancelAnimationFrame(roFrame);
      roFrame = requestAnimationFrame(() => {
        updateCollapsedPill();
      });
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      if (roFrame !== null) cancelAnimationFrame(roFrame);
      ro.disconnect();
    };
  }, [
    isSidebarCollapsed,
    location.pathname,
    location.search,
    pinnedEntitiesCount,
    pinnedTaskCount,
    updateCollapsedPill,
  ]);

  const handleSelectGroup = useCallback(
    (group: SidebarGroupModel) => {
      setOpenGroupIds(prev => {
        if (prev.includes(group.id)) {
          return prev.filter(id => id !== group.id);
        }
        return [...prev, group.id];
      });
    },
    [setOpenGroupIds]
  );

  const handleToggleNavPin = useCallback(
    (item: DrillMenuItem, _group: SidebarGroupModel) => {
      const nowPinned = toggleNavPinStore(item.id, profile?.id);
      if (nowPinned) {
        showPinToast(`📌 Đã ghim "${item.label}"`);
      }
    },
    [toggleNavPinStore, profile?.id, showPinToast]
  );

  // @dnd-kit Sensors & Handlers (Brief: UX_UI pin hover custom.docx)
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const payload = event.active.data.current as ActiveDragPayload | undefined;
    if (payload) setActiveDrag(payload);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const payload = event.active.data.current as ActiveDragPayload | undefined;
    setActiveDrag(null);
    if (!payload || !event.over) return;

    const overId = String(event.over.id);
    const activeId = String(event.active.id);

    // 1. Sidebar navigation buttons are not pinnable (only Tasks & Projects/Campaigns).
    if (payload.source === 'workspace-nav') {
      return;
    }

    if (activeId === overId) return;

    // 2. Reordering Pinned Nav Items
    if (payload.source === 'pinned-nav' && overId.startsWith('pinned-nav:')) {
      const oldNavId = activeId.replace('pinned-nav:', '');
      const newNavId = overId.replace('pinned-nav:', '');
      const oldIndex = pinnedNavIds.indexOf(oldNavId);
      const newIndex = pinnedNavIds.indexOf(newNavId);
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderPinnedNavs(arrayMove(pinnedNavIds, oldIndex, newIndex), profile?.id);
      }
      return;
    }

    // 3. Reordering Pinned Entities (Projects / Campaigns)
    if (payload.source === 'pinned-entity' && overId.startsWith('pinned-entity:')) {
      const keys = pinnedEntities.map(e => `pinned-entity:${e.kind}:${e.id}`);
      const oldIndex = keys.indexOf(activeId);
      const newIndex = keys.indexOf(overId);
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderPinnedEntities(arrayMove(pinnedEntities, oldIndex, newIndex), profile?.id);
      }
      return;
    }

    // 4. Reordering Pinned Tasks
    if (payload.source === 'pinned-task' && overId.startsWith('pinned-task:')) {
      const taskIds = pinnedTaskItems.map(t => t.id);
      const oldTaskId = activeId.replace('pinned-task:', '');
      const newTaskId = overId.replace('pinned-task:', '');
      const oldIndex = taskIds.indexOf(oldTaskId);
      const newIndex = taskIds.indexOf(newTaskId);
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderPinnedTasks(arrayMove(taskIds, oldIndex, newIndex), profile?.id);
      }
    }
  };

  const renderDragOverlayIcon = (drag: ActiveDragPayload) => {
    if (drag.navId) {
      const found = navLookup.get(drag.navId);
      if (found) return found.item.icon;
    }
    if (drag.source === 'pinned-entity') return <FolderKanban size={16} />;
    if (drag.source === 'pinned-task') return <CheckSquare size={16} />;
    return <Layers size={16} />;
  };

  return (
    <div className="w-full h-full min-h-0 relative z-10">
      <aside className={cn(
        'app-sidebar sb-work-flush w-full h-full min-h-0 overflow-hidden grid relative z-10',
        isSidebarCollapsed
          ? 'grid-rows-[auto_minmax(0,1fr)] justify-items-center py-2.5 px-0'
          : 'grid-rows-[auto_auto_minmax(0,1fr)_auto] pt-2.5 pb-2.5'
      )}>
        {/* Right-edge Drag Resize Handle (only when expanded; collapse/expand is toggle-button only) */}
        {!isSidebarCollapsed && (
          <div
            onMouseDown={e => {
              e.preventDefault();
              currentDragWidthRef.current =
                Number.isFinite(sidebarWidth) &&
                sidebarWidth >= MIN_SIDEBAR_WIDTH &&
                sidebarWidth <= MAX_SIDEBAR_WIDTH
                  ? sidebarWidth
                  : DEFAULT_SIDEBAR_WIDTH;
              setResizing(true);
            }}
            onDoubleClick={() => {
              document.documentElement.style.setProperty('--sidebar-width', `${DEFAULT_SIDEBAR_WIDTH}px`);
              setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
            }}
            title={lang === 'en' ? 'Drag to resize sidebar (Double click to reset)' : 'Kéo để thay đổi độ rộng Sidebar (Nhấp đúp để đặt lại)'}
            className={cn('sb-resize-handle hidden xl:grid xl:place-items-center', resizing && 'is-resizing')}
          >
            <span className="sb-resize-grip" />
          </div>
        )}

        {/* ==========================================
            HEADER & UNIVERSAL SEARCH
           ========================================== */}
        {isSidebarCollapsed ? (
          <div className="w-full grid justify-items-center gap-1.5 pb-1.5 border-b border-slate-200/70 dark:border-slate-800/80 mb-1">
            <button
              type="button"
              onClick={() => toggleSidebarCollapsed()}
              title={lang === 'en' ? 'Expand sidebar' : 'Mở rộng thanh bên'}
              aria-label={lang === 'en' ? 'Expand sidebar' : 'Mở rộng thanh bên'}
              className="sidebar-link sidebar-link-idle w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer"
            >
              <PanelLeft size={17} />
            </button>
            <div ref={collapsedSearchPanelRef} className="relative w-full grid place-items-center">
              <button
                type="button"
                onClick={() => {
                  setShowCollapsedSearch((prev) => {
                    const next = !prev;
                    if (next) requestAnimationFrame(() => collapsedSearchInputRef.current?.focus());
                    return next;
                  });
                }}
                title={lang === 'en' ? 'Search (⌘K)' : 'Tìm kiếm (⌘K)'}
                aria-label={lang === 'en' ? 'Search (⌘K)' : 'Tìm kiếm (⌘K)'}
                className={cn(
                  'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer',
                  showCollapsedSearch ? 'sidebar-link-active' : 'sidebar-link-idle'
                )}
              >
                <Search size={17} />
              </button>
              {showCollapsedSearch && (
                <>
                  <div className="dropdown-liquid-glass fixed left-[118px] top-3 z-[9998] w-72 p-2 rounded-[10px] grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border border-slate-200/80 dark:border-slate-700/80 shadow-xl">
                    <Search size={14} className="text-slate-400" />
                    <input
                      ref={collapsedSearchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={lang === 'en' ? 'Search tasks, projects...' : 'Tìm việc, dự án, nhân sự...'}
                      className="w-full bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={lang === 'en' ? 'Clear search' : 'Xóa tìm kiếm'}
                        className="p-0.5 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <SidebarUniversalSearch
                    query={searchQuery}
                    onClose={() => setShowCollapsedSearch(false)}
                    onClearQuery={() => setSearchQuery('')}
                    anchorRef={collapsedSearchPanelRef}
                    anchorPosition="side"
                    enrichedTasks={enrichedTasks}
                    enrichedTracks={enrichedTracks}
                    users={summary.users}
                    assets={[...summary.availableAssets, ...summary.busyAssets]}
                    navItems={collapsedNavItems}
                  />
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="grid place-items-center px-3 pb-2">
              <button
                type="button"
                onClick={() => navigate('/home')}
                title="K COFFEE · Home"
                className="cursor-pointer"
              >
                <PhucSinhLogoMotion variant="full" size="sidebar" animated={false} />
              </button>
            </div>

            <div
              ref={expandedSearchContainerRef}
              className="px-3 pb-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 relative"
            >
              <div className="h-8 rounded-[9px] bg-white/75 dark:bg-slate-900/55 border border-slate-200/80 dark:border-slate-700/70 px-2.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 focus-within:border-[#002e6d]/60 dark:focus-within:border-sky-400/60 transition-colors">
                <Search size={13} className="text-slate-400 shrink-0" />
                <input
                  ref={expandedSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setIsExpandedSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsExpandedSearchOpen(true);
                  }}
                  placeholder={lang === 'en' ? 'Search...' : 'Tìm kiếm...'}
                  aria-label={lang === 'en' ? 'Universal search' : 'Tìm kiếm nhanh'}
                  className="w-full min-w-0 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      expandedSearchInputRef.current?.focus();
                    }}
                    aria-label={lang === 'en' ? 'Clear search' : 'Xóa tìm kiếm'}
                    className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                ) : (
                  <kbd className="pointer-events-none px-1.5 py-0.5 rounded-[5px] text-[10px] font-bold bg-slate-100/90 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700/80 leading-none">
                    ⌘K
                  </kbd>
                )}
              </div>
              <button
                type="button"
                onClick={() => toggleSidebarCollapsed()}
                title={lang === 'en' ? 'Collapse sidebar' : 'Thu gọn thanh bên'}
                aria-label={lang === 'en' ? 'Collapse sidebar' : 'Thu gọn thanh bên'}
                className="w-8 h-8 rounded-[8px] grid place-items-center bg-transparent border-0 text-slate-500 hover:text-[#002e6d] hover:bg-blue-50/75 dark:bg-slate-900/55 dark:border dark:border-slate-700/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
              >
                <PanelLeft size={16} />
              </button>
              {isExpandedSearchOpen && (
                <SidebarUniversalSearch
                  query={searchQuery}
                  onClose={() => setIsExpandedSearchOpen(false)}
                  onClearQuery={() => setSearchQuery('')}
                  anchorRef={expandedSearchContainerRef}
                  anchorPosition="bottom"
                  enrichedTasks={enrichedTasks}
                  enrichedTracks={enrichedTracks}
                  users={summary.users}
                  assets={[...summary.availableAssets, ...summary.busyAssets]}
                  navItems={collapsedNavItems}
                />
              )}
            </div>
          </>
        )}

        {/* ==========================================
            MIDDLE NAVIGATION: COLLAPSED OR FULL DND
           ========================================== */}
        {isSidebarCollapsed ? (
          <div
            ref={collapsedNavSurfaceRef}
            onPointerOver={handleCollapsedPointerOver}
            onPointerLeave={handleCollapsedPointerLeave}
            className="min-h-0 w-full overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden grid grid-flow-row justify-items-center content-start gap-1.5 py-1 relative has-sliding-pill"
          >
            {/* Collapsed Active Sliding Pill */}
            <div
              aria-hidden="true"
              data-visible={collapsedActivePill.visible ? 'true' : 'false'}
              className={cn(
                'sb-sliding-active-pill is-collapsed-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100',
                isCollapsedInstant && 'is-instant'
              )}
              style={
                {
                  '--pill-x': `${collapsedActivePill.x}px`,
                  '--pill-y': `${collapsedActivePill.y}px`,
                  '--pill-w': `${collapsedActivePill.width}px`,
                  '--pill-h': `${collapsedActivePill.height}px`,
                } as React.CSSProperties
              }
            />

            {/* Collapsed Hover Sliding Pill */}
            <div
              aria-hidden="true"
              data-visible={collapsedHoverPill.visible ? 'true' : 'false'}
              className={cn(
                'sb-sliding-hover-pill is-collapsed-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100',
                isCollapsedHoverInstant && 'is-instant'
              )}
              style={
                {
                  '--pill-x': `${collapsedHoverPill.x}px`,
                  '--pill-y': `${collapsedHoverPill.y}px`,
                  '--pill-w': `${collapsedHoverPill.width}px`,
                  '--pill-h': `${collapsedHoverPill.height}px`,
                } as React.CSSProperties
              }
            />
            {/* Pinned Tasks and Entities when Sidebar is Collapsed / Cropped */}
            {(pinnedTaskItems.length > 0 || pinnedEntities.length > 0) && (
              <div className="w-full grid grid-cols-1 justify-items-center gap-1.5 pb-1.5 border-b border-gray-200/80 dark:border-slate-800/80 mb-1">
                {pinnedTaskItems.map(task => {
                  const href = task.href || `/workflow?task=${encodeURIComponent(task.id)}`;
                  const taskQuery = href.includes('?') ? href.split('?')[1] : '';
                  const active = taskQuery
                    ? location.pathname === href.split('?')[0] && location.search.includes(taskQuery)
                    : false;

                  return (
                    <div key={`col-pinned-task-${task.id}`} className="group/nav relative grid place-items-center w-full">
                      <button
                        type="button"
                        onClick={() => navigate(href)}
                        className={cn(
                          'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative',
                          active
                            ? 'sidebar-link-active'
                            : 'sidebar-link-idle hover:bg-blue-50 dark:hover:bg-[#002e6d]/30 text-blue-600 dark:text-sky-400'
                        )}
                        title={task.title}
                      >
                        <CheckSquare size={17} strokeWidth={2.2} />
                        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-blue-500 ring-1 ring-white dark:ring-[#0a192f]" />
                      </button>
                      <div className="pointer-events-none absolute left-full ml-3 z-[9999] hidden group-hover/nav:grid grid-flow-col auto-cols-max items-center whitespace-nowrap rounded-[6px] bg-gray-900 dark:bg-[#0a192f] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl border border-gray-800 dark:border-slate-700">
                        <span className="text-blue-400 mr-1.5 font-bold">📌 {lang === 'en' ? 'Task:' : 'Công việc:'}</span> {task.title}
                      </div>
                    </div>
                  );
                })}

                {pinnedEntities.map(entity => {
                  const href =
                    entity.kind === 'campaign'
                      ? `/projects?campaign=${encodeURIComponent(entity.id)}`
                      : `/projects?project=${encodeURIComponent(entity.id)}`;
                  const active =
                    location.pathname === '/projects' &&
                    location.search.includes(`${entity.kind}=${entity.id}`);

                  return (
                    <div key={`col-pinned-ent-${entity.kind}-${entity.id}`} className="group/nav relative grid place-items-center w-full">
                      <button
                        type="button"
                        onClick={() => navigate(href)}
                        className={cn(
                          'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative',
                          active
                            ? 'sidebar-link-active'
                            : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                        )}
                        title={entity.name}
                      >
                        {entity.kind === 'campaign' ? (
                          <Megaphone size={16} className="text-amber-500" />
                        ) : (
                          <FolderKanban size={16} className="text-violet-500" />
                        )}
                        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500 ring-1 ring-white dark:ring-[#0a192f]" />
                      </button>
                      <div className="pointer-events-none absolute left-full ml-3 z-[9999] hidden group-hover/nav:grid grid-flow-col auto-cols-max items-center whitespace-nowrap rounded-[6px] bg-gray-900 dark:bg-[#0a192f] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl border border-gray-800 dark:border-slate-700">
                        <span className="text-amber-400 mr-1.5 font-bold">📌 {entity.kind === 'campaign' ? 'Campaign:' : 'Project:'}</span> {entity.name}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {collapsedNavItems
              .filter((item) => item.id !== 'software-update')
              .map(item => {
                const [basePath, query] = (item.path || '').split('?');
                const active =
                  Boolean(item.path) &&
                  location.pathname === basePath &&
                  (!query || location.search.includes(query));
                const isInbox = basePath === '/inbox';

                return (
                  <div key={item.id} className="group/nav relative grid place-items-center shrink-0 w-full">
                    <NavLink
                      to={item.path}
                      onMouseEnter={(e) => showTooltip(item.label, e)}
                      onMouseLeave={hideTooltip}
                      className={cn(
                        'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative shrink-0',
                        active
                          ? 'sidebar-link-active'
                          : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                      )}
                      title={item.label}
                    >
                      <span className="[&>svg]:w-[18px] [&>svg]:h-[18px] grid place-items-center">{item.icon}</span>
                      {isInbox && inboxUnread > 0 && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0a192f]" />
                      )}
                    </NavLink>
                  </div>
                );
              })}

            {activeSection === 'work' && (projectTracks.length > 0 || campaignTracks.length > 0) && (
              <div className="w-6 h-px bg-slate-200/80 dark:bg-slate-700/70 my-1" role="separator" aria-hidden="true" />
            )}

            {activeSection === 'work' && projectTracks.map(track => {
              const isActive = activeProjectId === String(track.track.entity_id);
              return (
                <div key={`col-proj-${track.key}`} className="relative grid place-items-center shrink-0 w-full">
                  <button
                    type="button"
                    onClick={() => navigate(track.projectsHref)}
                    title={track.name}
                    aria-label={track.name}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative shrink-0',
                      isActive
                        ? 'sidebar-link-active'
                        : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                    )}
                  >
                    <FolderKanban size={16} className="text-violet-500" />
                  </button>
                </div>
              );
            })}

            {activeSection === 'chat' && chatChannels.length > 0 && (
              <div className="w-6 h-px bg-slate-200/80 dark:bg-slate-700/70 my-1" role="separator" aria-hidden="true" />
            )}

            {activeSection === 'chat' && chatChannels.map((ch) => {
              const isActive = location.pathname.startsWith('/chat') && activeChatChannelId === ch.id;
              const unread = chatUnreadCounts.byChannel[ch.id] || 0;
              return (
                <div key={`col-ch-${ch.id}`} className="relative grid place-items-center shrink-0 w-full">
                  <button
                    type="button"
                    onClick={() => navigate(`/chat?channel=${encodeURIComponent(ch.id)}`)}
                    onMouseEnter={(e) => showTooltip(`# ${ch.name}`, e)}
                    onMouseLeave={hideTooltip}
                    title={`# ${ch.name}`}
                    aria-label={`# ${ch.name}`}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative shrink-0',
                      isActive
                        ? 'sidebar-link-active'
                        : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                    )}
                  >
                    <Hash size={16} />
                    {unread > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0a192f]" />
                    )}
                  </button>
                </div>
              );
            })}

            {activeSection === 'chat' && collapsedDmUsers.length > 0 && (
              <div className="w-6 h-px bg-slate-200/80 dark:bg-slate-700/70 my-1" role="separator" aria-hidden="true" />
            )}

            {activeSection === 'chat' && collapsedDmUsers.map((u) => {
              const uId = String(u.id);
              const isActive = location.pathname.startsWith('/chat') && activeChatDmId === uId;
              const unread = chatUnreadCounts.byDm[uId] || 0;
              return (
                <div key={`col-dm-${uId}`} className="relative grid place-items-center shrink-0 w-full">
                  <button
                    type="button"
                    onClick={() => navigate(`/chat?dm=${encodeURIComponent(uId)}`)}
                    onMouseEnter={(e) => showTooltip(u.name, e)}
                    onMouseLeave={hideTooltip}
                    title={u.name}
                    aria-label={u.name}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative shrink-0',
                      isActive
                        ? 'sidebar-link-active'
                        : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                    )}
                  >
                    <Avatar name={u.name} src={u.avatar_url || undefined} className="w-6 h-6 text-[9px]" />
                    {unread > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0a192f]" />
                    )}
                  </button>
                </div>
              );
            })}

            {activeSection === 'work' && campaignTracks.map(track => {
              const isActive = activeCampaignId === String(track.track.entity_id);
              return (
                <div key={`col-camp-${track.key}`} className="relative grid place-items-center shrink-0 w-full">
                  <button
                    type="button"
                    onClick={() => navigate(track.projectsHref)}
                    title={track.name}
                    aria-label={track.name}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'sidebar-link w-9 h-9 rounded-[8px] grid place-items-center transition-all cursor-pointer relative shrink-0',
                      isActive
                        ? 'sidebar-link-active'
                        : 'sidebar-link-idle hover:bg-gray-100 dark:hover:bg-[#0a192f]'
                    )}
                  >
                    <Megaphone size={16} className="text-amber-500" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveDrag(null)}
          >
            <div className="min-h-0 overflow-y-auto px-3.5 custom-scrollbar">
              <div
                ref={expandedNavSurfaceRef}
                onPointerOver={handleExpandedPointerOver}
                onPointerLeave={handleExpandedPointerLeave}
                className="relative min-h-full has-sliding-pill pb-2"
              >
                {/* Expanded Active Sliding Pill */}
                <div
                  aria-hidden="true"
                  data-visible={expandedActivePill.visible ? 'true' : 'false'}
                  className={cn(
                    'sb-sliding-active-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100',
                    isExpandedInstant && 'is-instant'
                  )}
                  style={
                    {
                      '--pill-x': `${expandedActivePill.x}px`,
                      '--pill-y': `${expandedActivePill.y}px`,
                      '--pill-w': `${expandedActivePill.width}px`,
                      '--pill-h': `${expandedActivePill.height}px`,
                    } as React.CSSProperties
                  }
                />

                {/* Expanded Hover Sliding Pill */}
                <div
                  aria-hidden="true"
                  data-visible={expandedHoverPill.visible ? 'true' : 'false'}
                  className={cn(
                    'sb-sliding-hover-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible="true"]:opacity-100',
                    isExpandedHoverInstant && 'is-instant'
                  )}
                  style={
                    {
                      '--pill-x': `${expandedHoverPill.x}px`,
                      '--pill-y': `${expandedHoverPill.y}px`,
                      '--pill-w': `${expandedHoverPill.width}px`,
                      '--pill-h': `${expandedHoverPill.height}px`,
                    } as React.CSSProperties
                  }
                />

              {/* ZONE 2: WORKSPACE ACCORDION GROUPS */}
              {activeSection !== 'chat' && (
              <div className="relative space-y-1">
                {/* Sliding Active Group Bar on Left Spine (multi-group mode only) */}
                {groups.length > 1 && (
                  <div
                    aria-hidden="true"
                    className="sb-spine-active-bar [transform:translateY(var(--spine-y,0px))] h-[var(--spine-h,0px)]"
                    style={
                      {
                        '--spine-y': `${spineIndicator.top}px`,
                        '--spine-h': `${spineIndicator.height}px`,
                      } as React.CSSProperties
                    }
                  />
                )}

                {groups.map(group => (
                  <SidebarTreeGroupSection
                    key={group.id}
                    group={group}
                    isOpen={openGroupIds.includes(group.id)}
                    onSelectGroup={handleSelectGroup}
                    currentPath={location.pathname}
                    currentSearch={location.search}
                    openDropdownItemId={openDropdownItemId}
                    onToggleItemDropdown={handleToggleItemDropdown}
                    onNavigate={path => navigate(path)}
                    pinnedNavIds={pinnedNavIds}
                    onToggleNavPin={handleToggleNavPin}
                    onToggleTaskPin={taskId => {
                      const wasPinned = pinnedTaskIds.includes(taskId);
                      togglePin(taskId);
                      if (!wasPinned) {
                        showPinToast('📌 Đã ghim công việc lên đầu danh sách');
                      }
                    }}
                    onItemCheck={handleItemCheck}
                  />
                ))}
              </div>
              )}

              {activeSection === 'chat' && <ChatSidebarSection />}

              {activeSection === 'reports' && (
                <div className="sb-work-quick-section">
                  <div className="sb-work-divider" role="separator" aria-hidden="true" />
                  <div className="px-2 pb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {lang === 'en' ? 'EXPORT' : 'XUẤT DỮ LIỆU'}
                  </div>
                  <div className="grid gap-1">
                    <button
                      type="button"
                      onClick={() => handleReportExport('pdf')}
                      className="sb-work-acc-item"
                    >
                      <span className="sb-work-acc-icon text-rose-500">
                        <FileText size={14} />
                      </span>
                      <span className="sb-work-acc-name">{lang === 'en' ? 'Export PDF' : 'Xuất PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportExport('csv')}
                      className="sb-work-acc-item"
                    >
                      <span className="sb-work-acc-icon text-emerald-500">
                        <Download size={14} />
                      </span>
                      <span className="sb-work-acc-name">{lang === 'en' ? 'Export CSV / Excel' : 'Xuất CSV / Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReportExport('png')}
                      className="sb-work-acc-item"
                    >
                      <span className="sb-work-acc-icon text-sky-500">
                        <Download size={14} />
                      </span>
                      <span className="sb-work-acc-name">{lang === 'en' ? 'Export PNG (A4)' : 'Xuất PNG (A4)'}</span>
                    </button>
                  </div>
                </div>
              )}

              {activeSection === 'work' && (
                <div className="sb-work-quick-section">
                  <div className="sb-work-divider" role="separator" aria-hidden="true" />

                  {pinnedTaskItems.length > 0 && (
                    <div className="sb-work-accordion">
                      <div className="sb-work-acc-head">
                        <button
                          type="button"
                          onClick={() => setWorkPinnedTasksOpen(prev => !prev)}
                          aria-expanded={workPinnedTasksOpen}
                          className="sb-work-acc-toggle"
                        >
                          <span className="sb-work-acc-chevron">
                            {workPinnedTasksOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          </span>
                          <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                            <Pin size={13} className="text-blue-500 shrink-0" />
                            <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                              {lang === 'en' ? 'Pinned Tasks' : 'Công việc đã ghim'}
                            </span>
                            <span className="rounded-full bg-blue-100 dark:bg-sky-500/20 px-1.5 py-0.5 text-[10.5px] font-bold text-blue-600 dark:text-sky-300 leading-none">
                              {pinnedTaskItems.length}
                            </span>
                          </span>
                        </button>
                      </div>
                      {workPinnedTasksOpen && (
                        <div className="sb-work-acc-list">
                          {pinnedTaskItems.map(task => {
                            const href = task.href || `/workflow?task=${encodeURIComponent(task.id)}`;
                            const taskQuery = href.includes('?') ? href.split('?')[1] : '';
                            const isActive = taskQuery
                              ? location.pathname === href.split('?')[0] && location.search.includes(taskQuery)
                              : false;
                            const taskIcon =
                              task.trackTone === 'project' ? (
                                <FolderKanban size={13} />
                              ) : task.trackTone === 'campaign' ? (
                                <Megaphone size={13} />
                              ) : (
                                <CheckSquare size={13} />
                              );
                            const iconTone =
                              task.trackTone === 'project'
                                ? 'text-violet-500/85'
                                : task.trackTone === 'campaign'
                                  ? 'text-amber-500/85'
                                  : 'text-blue-500/85';
                            return (
                              <div key={`work-pin-${task.id}`} className="group/pin relative grid grid-cols-[minmax(0,1fr)_auto] items-center">
                                <button
                                  type="button"
                                  onClick={() => navigate(href)}
                                  aria-current={isActive ? 'page' : undefined}
                                  title={task.title}
                                  className={`sb-work-acc-item${isActive ? ' is-active' : ''}`}
                                >
                                  <span className={`sb-work-acc-icon ${iconTone}`}>
                                    {taskIcon}
                                  </span>
                                  <span className="sb-work-acc-name">{task.title}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePin(task.id);
                                    showPinToast(lang === 'en' ? 'Unpinned task' : 'Đã bỏ ghim công việc');
                                  }}
                                  title={lang === 'en' ? 'Unpin' : 'Bỏ ghim'}
                                  aria-label={lang === 'en' ? 'Unpin' : 'Bỏ ghim'}
                                  className="opacity-0 group-hover/pin:opacity-100 focus-visible:opacity-100 w-5 h-5 mr-0.5 rounded-[5px] grid place-items-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer shrink-0"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="sb-work-accordion">
                    <div className="sb-work-acc-head">
                      <button
                        type="button"
                        onClick={() => setWorkProjectsOpen(prev => !prev)}
                        aria-expanded={workProjectsOpen}
                        className="sb-work-acc-toggle"
                      >
                        <span className="sb-work-acc-chevron">
                          {workProjectsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </span>
                        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                          <FolderKanban size={14} className="text-violet-500 shrink-0" />
                          <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                            {lang === 'en' ? 'Projects' : 'Dự án'}
                          </span>
                          <span className="rounded-full bg-violet-100 dark:bg-violet-500/20 px-1.5 py-0.5 text-[10.5px] font-bold text-violet-600 dark:text-violet-400 leading-none">
                            {projectTracks.length}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/projects?action=new')}
                        title={lang === 'en' ? 'New project' : 'Tạo dự án mới'}
                        aria-label={lang === 'en' ? 'New project' : 'Tạo dự án mới'}
                        className="sb-work-acc-add"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    {workProjectsOpen && (
                      <div className="sb-work-acc-list">
                        {projectTracks.length === 0 ? (
                          <div className="sb-work-acc-empty">
                            {lang === 'en' ? 'No projects yet' : 'Chưa có dự án'}
                          </div>
                        ) : (
                          projectTracks.map(track => {
                            const entityId = String(track.track.entity_id);
                            const isActive = activeProjectId === entityId;
                            const isEntityPinned = pinnedProjectOrder.has(entityId);
                            const isMenuOpen = workEntityMenu?.key === track.key;
                            return (
                              <div key={track.key} className="group/ent relative grid grid-cols-[minmax(0,1fr)_auto] items-center">
                                <button
                                  type="button"
                                  onClick={() => navigate(track.projectsHref)}
                                  aria-current={isActive ? 'page' : undefined}
                                  title={track.name}
                                  className={`sb-work-acc-item${isActive ? ' is-active' : ''}`}
                                >
                                  <span className="sb-work-acc-icon text-violet-500/80">
                                    <FolderKanban size={14} />
                                  </span>
                                  <span className="sb-work-acc-name">{track.name}</span>
                                </button>
                                <div className="relative grid place-items-center shrink-0 pr-0.5">
                                  {isEntityPinned && !isMenuOpen && (
                                    <span className="col-start-1 row-start-1 pointer-events-none text-violet-500 dark:text-violet-400 group-hover/ent:opacity-0 transition-opacity">
                                      <Pin size={11} />
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isMenuOpen) {
                                        setWorkEntityMenu(null);
                                        return;
                                      }
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const menuW = 176;
                                      setWorkEntityMenu({
                                        key: track.key,
                                        top: Math.min(rect.top, window.innerHeight - 96),
                                        left: Math.min(rect.right + 6, window.innerWidth - menuW - 12),
                                        kind: track.kind,
                                        id: entityId,
                                        name: track.name,
                                        href: track.projectsHref,
                                        isPinned: isEntityPinned,
                                      });
                                    }}
                                    aria-expanded={isMenuOpen}
                                    aria-label={lang === 'en' ? 'More actions' : 'Thao tác khác'}
                                    className={`col-start-1 row-start-1 w-6 h-6 rounded-[6px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-opacity cursor-pointer ${
                                      isMenuOpen ? 'opacity-100 bg-slate-200/70 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200' : 'opacity-0 group-hover/ent:opacity-100 focus-visible:opacity-100'
                                    }`}
                                  >
                                    <MoreHorizontal size={13} />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  <div className="sb-work-accordion">
                    <div className="sb-work-acc-head">
                      <button
                        type="button"
                        onClick={() => setWorkCampaignsOpen(prev => !prev)}
                        aria-expanded={workCampaignsOpen}
                        className="sb-work-acc-toggle"
                      >
                        <span className="sb-work-acc-chevron">
                          {workCampaignsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </span>
                        <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                          <Megaphone size={14} className="text-amber-500 shrink-0" />
                          <span className="text-gray-800 dark:text-slate-100 normal-case tracking-normal text-[12.5px] font-bold truncate">
                            {lang === 'en' ? 'Campaigns' : 'Chiến dịch'}
                          </span>
                          <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-600 dark:text-amber-400 leading-none">
                            {campaignTracks.length}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/projects?action=new')}
                        title={lang === 'en' ? 'New campaign' : 'Tạo chiến dịch mới'}
                        aria-label={lang === 'en' ? 'New campaign' : 'Tạo chiến dịch mới'}
                        className="sb-work-acc-add"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    {workCampaignsOpen && (
                      <div className="sb-work-acc-list">
                        {campaignTracks.length === 0 ? (
                          <div className="sb-work-acc-empty">
                            {lang === 'en' ? 'No campaigns yet' : 'Chưa có chiến dịch'}
                          </div>
                        ) : (
                          campaignTracks.map(track => {
                            const entityId = String(track.track.entity_id);
                            const isActive = activeCampaignId === entityId;
                            const isEntityPinned = pinnedCampaignOrder.has(entityId);
                            const isMenuOpen = workEntityMenu?.key === track.key;
                            return (
                              <div key={track.key} className="group/ent relative grid grid-cols-[minmax(0,1fr)_auto] items-center">
                                <button
                                  type="button"
                                  onClick={() => navigate(track.projectsHref)}
                                  aria-current={isActive ? 'page' : undefined}
                                  title={track.name}
                                  className={`sb-work-acc-item${isActive ? ' is-active' : ''}`}
                                >
                                  <span className="sb-work-acc-icon text-amber-500/80">
                                    <Megaphone size={14} />
                                  </span>
                                  <span className="sb-work-acc-name">{track.name}</span>
                                </button>
                                <div className="relative grid place-items-center shrink-0 pr-0.5">
                                  {isEntityPinned && !isMenuOpen && (
                                    <span className="col-start-1 row-start-1 pointer-events-none text-amber-500 dark:text-amber-400 group-hover/ent:opacity-0 transition-opacity">
                                      <Pin size={11} />
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isMenuOpen) {
                                        setWorkEntityMenu(null);
                                        return;
                                      }
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const menuW = 176;
                                      setWorkEntityMenu({
                                        key: track.key,
                                        top: Math.min(rect.top, window.innerHeight - 96),
                                        left: Math.min(rect.right + 6, window.innerWidth - menuW - 12),
                                        kind: track.kind,
                                        id: entityId,
                                        name: track.name,
                                        href: track.projectsHref,
                                        isPinned: isEntityPinned,
                                      });
                                    }}
                                    aria-expanded={isMenuOpen}
                                    aria-label={lang === 'en' ? 'More actions' : 'Thao tác khác'}
                                    className={`col-start-1 row-start-1 w-6 h-6 rounded-[6px] grid place-items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-opacity cursor-pointer ${
                                      isMenuOpen ? 'opacity-100 bg-slate-200/70 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200' : 'opacity-0 group-hover/ent:opacity-100 focus-visible:opacity-100'
                                    }`}
                                  >
                                    <MoreHorizontal size={13} />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
              </div>
            </div>

            {/* Floating Drag Overlay */}
            <DragOverlay dropAnimation={null}>
              {activeDrag ? (
                <div className="sb-dragging-floating-pill">
                  <span className="inline-grid place-items-center text-blue-400">
                    {renderDragOverlayIcon(activeDrag)}
                  </span>
                  <span className="truncate max-w-[180px]">{activeDrag.label}</span>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {workEntityMenu &&
          createPortal(
            <div
              ref={workEntityMenuRef}
              data-filter-popover="true"
              data-anchored-popover="true"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: `${workEntityMenu.top}px`,
                left: `${workEntityMenu.left}px`,
                zIndex: 9999,
              }}
              className="dropdown-liquid-glass w-44 p-1 rounded-[10px] grid gap-0.5"
              role="menu"
            >
              <button
                type="button"
                onClick={() => {
                  const wasPinned = workEntityMenu.isPinned;
                  toggleEntityPin(
                    { kind: workEntityMenu.kind, id: workEntityMenu.id, name: workEntityMenu.name },
                    profile?.id
                  );
                  setWorkEntityMenu(null);
                  showPinToast(
                    wasPinned
                      ? (lang === 'en' ? 'Unpinned from top' : 'Đã bỏ ghim')
                      : (lang === 'en' ? 'Pinned to top' : 'Đã ghim lên đầu')
                  );
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-[7px] text-xs font-medium grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-sky-400/15 transition-colors cursor-pointer"
                role="menuitem"
              >
                <Pin size={13} className={workEntityMenu.isPinned ? 'text-rose-500' : 'text-blue-500'} />
                <span className="truncate">
                  {workEntityMenu.isPinned
                    ? (lang === 'en' ? 'Unpin' : 'Bỏ ghim')
                    : (lang === 'en' ? 'Pin to top' : 'Ghim lên đầu')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetHref = workEntityMenu.href;
                  setWorkEntityMenu(null);
                  navigate(targetHref);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-[7px] text-xs font-medium grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-sky-400/15 transition-colors cursor-pointer"
                role="menuitem"
              >
                <ExternalLink size={13} className="text-slate-400" />
                <span className="truncate">{lang === 'en' ? 'Open details' : 'Mở chi tiết'}</span>
              </button>
            </div>,
            document.body
          )}

        {/* Floating Toast Pill Feedback when pinning */}
        {pinToastMessage && (
          <div role="status" aria-live="polite" className="sb-pin-toast-pill">
            <span>{pinToastMessage}</span>
          </div>
        )}

        {/* ==========================================
            ZONE 3: WORK SIDEBAR FOOTER
           ========================================== */}
        {!isSidebarCollapsed && (
          <div className="mt-auto px-3 pt-2 border-t border-[rgb(210_230_255/48%)] dark:border-slate-800/80 space-y-1.5">
            {officialReadEnabled && (
              <NavLink
                to="/main-view"
                className={({ isActive }) =>
                  cn(
                    'sidebar-link grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-xs font-medium border border-transparent',
                    isActive ? 'sidebar-link-active' : 'sidebar-link-idle'
                  )
                }
              >
                <ExternalLink size={13} />
                <span className="truncate">{lang === 'en' ? 'Main Monitor · Read-only' : 'Theo dõi Main · Chỉ đọc'}</span>
              </NavLink>
            )}

            <div className="pt-1 pb-0.5 px-2 text-center select-none">
              <span className="text-[10px] font-semibold tracking-wider text-slate-400 dark:text-slate-500 uppercase">
                Making by Design Team
              </span>
            </div>
          </div>
        )}

      </aside>
    </div>
  );
};
