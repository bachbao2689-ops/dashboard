import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useTasks, type Task } from '../hooks/useTasks';
import { useWorkspaceData } from '../hooks/useWorkspaceData';
import { useSidebarTrackingData } from '../hooks/useSidebarTrackingData';
import { useTranslation } from '../i18n/translations';
import { canViewTeamManagement, isAdmin, isGlobalManager, isDepartmentLeader } from '../lib/roleScope';
import { Avatar } from '../components/common/Avatar';
import { StatusBadge } from '../components/common/StatusBadge';
import { FilterPopover } from '../components/common/filters/FilterPopover';
import { checkDateMatch } from '../components/features/projects/CampaignPanel';
import { TaskDetailPanel } from '../components/features/tasks/TaskDetailPanel';
import { SubtaskDetailPanel } from '../components/features/projects/SubtaskDetailPanel';
import { ProjectCampaignDetailPanel } from '../components/features/projects/ProjectCampaignDetailPanel';
import { ProfileHeader } from '../components/features/profile/ProfileHeader';
import { InlineDirectText, InlineDatePopover, InlinePeoplePopover, InlineStatusPopover } from '../components/common/QuickEditPopovers';
import { supabase } from '../services/supabase';
import { workAssignmentPeople } from '../lib/workAccessScope';
import toast from 'react-hot-toast';
import { useSmartDrawerOutsideClose } from '../hooks/useSmartDrawerOutsideClose';
import { taskKey } from '../lib/taskTracking';
import {
  useHomePerformanceState,
  StaffSpotlightScopePicker,
  StaffSpotlightWidget,
  CompletionAllocationWidget,
  ActivityHistoryWidget,
  UpcomingProjectsWidget,
} from '../components/features/dashboard/HomePerformanceWidgets';
import {
  ActivityDensityPill,
  type ActivityDensity,
} from '../components/features/dashboard/DashboardActivityHistory';
import {
  Activity,
  BarChart2,
  CheckSquare,
  ChevronRight,
  Clock,
  FolderKanban,
  Layers,
  Megaphone,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  User,
  Users,
} from '../components/common/icons';

type AssignedTab = 'week' | 'upcoming' | 'overdue' | 'done';
type MineTab = 'upcoming' | 'overdue' | 'done';

const BASIC_WIDGETS = [
  'assigned',
  'mine',
  'projects',
  'members',
  'guide',
] as const;

const PERF_WIDGETS = [
  'staff_spotlight',
  'performance_charts',
  'activity_history',
  'upcoming_projects',
] as const;

const ALL_WIDGETS = [...BASIC_WIDGETS, ...PERF_WIDGETS] as const;
type WidgetKey = (typeof ALL_WIDGETS)[number];

interface WidgetRect {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
}

interface WidgetRatioRect {
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  z: number;
}

const DEFAULT_BASIC_VISIBLE: WidgetKey[] = ['mine', 'assigned', 'projects', 'members'];
const DEFAULT_PERF_VISIBLE: WidgetKey[] = [
  'mine',
  'assigned',
  'staff_spotlight',
  'performance_charts',
  'projects',
  'members',
  'activity_history',
];
const DEFAULT_WIDGET_ORDER: WidgetKey[] = [...ALL_WIDGETS];
const MIN_WIDGET_W = 165;
const MIN_WIDGET_H = 140;

function buildDefaultRatios(canViewPerf: boolean): Record<WidgetKey, WidgetRatioRect> {
  if (!canViewPerf) {
    return {
      mine: { rx: 0, ry: 0, rw: 0.495, rh: 0.492, z: 1 },
      assigned: { rx: 0.505, ry: 0, rw: 0.495, rh: 0.492, z: 2 },
      projects: { rx: 0, ry: 0.508, rw: 0.495, rh: 0.492, z: 3 },
      members: { rx: 0.505, ry: 0.508, rw: 0.495, rh: 0.492, z: 4 },
      guide: { rx: 0, ry: 0, rw: 0.495, rh: 0.36, z: 5 },
      staff_spotlight: { rx: 0, ry: 0, rw: 0.495, rh: 0.492, z: 6 },
      performance_charts: { rx: 0, ry: 0, rw: 0.495, rh: 0.492, z: 7 },
      activity_history: { rx: 0.505, ry: 0, rw: 0.495, rh: 1, z: 8 },
      upcoming_projects: { rx: 0.505, ry: 0, rw: 0.495, rh: 0.492, z: 9 },
    };
  }

  return {
    mine: { rx: 0, ry: 0, rw: 0.245, rh: 0.455, z: 1 },
    assigned: { rx: 0.257, ry: 0, rw: 0.28, rh: 0.455, z: 2 },
    staff_spotlight: { rx: 0.549, ry: 0, rw: 0.224, rh: 0.455, z: 3 },
    performance_charts: { rx: 0, ry: 0.472, rw: 0.355, rh: 0.528, z: 4 },
    projects: { rx: 0.367, ry: 0.472, rw: 0.197, rh: 0.528, z: 5 },
    members: { rx: 0.576, ry: 0.472, rw: 0.197, rh: 0.528, z: 6 },
    activity_history: { rx: 0.785, ry: 0, rw: 0.215, rh: 1, z: 7 },
    guide: { rx: 0, ry: 0, rw: 0.45, rh: 0.36, z: 8 },
    upcoming_projects: { rx: 0.367, ry: 0.472, rw: 0.406, rh: 0.528, z: 9 },
  };
}

function isTaskDone(task: Task): boolean {
  return task.status === 'done';
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDaysIso(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() + days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDueShort(dueDate?: string | null): string {
  if (!dueDate) return '';
  const datePart = dueDate.slice(0, 10);
  const [, m, d] = datePart.split('-');
  if (!m || !d) return datePart;
  return `${d}/${m}`;
}

type SubTabTone = 'blue' | 'sky' | 'rose' | 'emerald';

interface SubTabOption<T extends string> {
  key: T;
  label: string;
  tone?: SubTabTone;
}

const SUBTAB_TONE_STYLES: Record<
  SubTabTone,
  { pillBg: string; pillBorder: string; text: string; dot: string }
> = {
  blue: {
    pillBg: 'rgba(37, 99, 235, 0.14)',
    pillBorder: 'rgba(59, 130, 246, 0.34)',
    text: 'text-[#002e6d] dark:text-blue-300',
    dot: 'bg-blue-600 dark:bg-blue-400',
  },
  sky: {
    pillBg: 'rgba(14, 165, 233, 0.14)',
    pillBorder: 'rgba(56, 189, 248, 0.36)',
    text: 'text-sky-700 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
  rose: {
    pillBg: 'rgba(244, 63, 94, 0.14)',
    pillBorder: 'rgba(251, 113, 133, 0.36)',
    text: 'text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  emerald: {
    pillBg: 'rgba(16, 185, 129, 0.14)',
    pillBorder: 'rgba(52, 211, 153, 0.36)',
    text: 'text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
};

function SlidingSubTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SubTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [pillStyle, setPillStyle] = useState<{ x: number; y: number; width: number; height: number; visible: boolean }>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    visible: false,
  });
  const optionsKey = options.map((o) => `${o.key}:${o.label}`).join('|');
  const activeOpt = options.find((o) => o.key === value);
  const activeToneStyle = activeOpt?.tone ? SUBTAB_TONE_STYLES[activeOpt.tone] : null;

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const syncPill = () => {
      const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
      if (!activeEl) return;
      setPillStyle({
        x: activeEl.offsetLeft,
        y: activeEl.offsetTop,
        width: activeEl.offsetWidth,
        height: activeEl.offsetHeight,
        visible: true,
      });
    };
    syncPill();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPill) : null;
    if (ro) {
      ro.observe(surface);
      const activeEl = surface.querySelector<HTMLElement>('[data-active="true"]');
      if (activeEl) ro.observe(activeEl);
    }
    return () => ro?.disconnect();
  }, [value, optionsKey]);

  return (
    <div className="max-w-full overflow-x-auto [scrollbar-width:none] p-1.5 -m-1.5 justify-self-start">
      <div
        ref={surfaceRef}
        className="home-sliding-tabs relative inline-grid grid-flow-col auto-cols-max items-center gap-1 p-1 rounded-[10px] overflow-visible"
      >
      <div
        aria-hidden="true"
        data-visible={pillStyle.visible ? 'true' : 'false'}
        data-tone={activeOpt?.tone || undefined}
        className="sb-sliding-active-pill [transform:translate3d(var(--pill-x,0px),var(--pill-y,0px),0)] w-[var(--pill-w,0px)] h-[var(--pill-h,0px)] opacity-0 data-[visible='true']:opacity-100"
        style={
          {
            '--pill-x': `${pillStyle.x}px`,
            '--pill-y': `${pillStyle.y}px`,
            '--pill-w': `${pillStyle.width}px`,
            '--pill-h': `${pillStyle.height}px`,
            ...(activeToneStyle
              ? {
                  background: activeToneStyle.pillBg,
                  borderColor: activeToneStyle.pillBorder,
                }
              : {}),
          } as React.CSSProperties
        }
      />
      {options.map((opt) => {
        const active = opt.key === value;
        const toneStyle = opt.tone ? SUBTAB_TONE_STYLES[opt.tone] : null;
        return (
          <button
            key={opt.key}
            type="button"
            data-active={active ? 'true' : 'false'}
            data-tone={opt.tone || undefined}
            onClick={() => onChange(opt.key)}
            className={`relative z-10 px-2.5 py-1 rounded-[8px] text-[11.5px] leading-4 font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? toneStyle
                  ? toneStyle.text
                  : 'text-[#002e6d] dark:text-[#85df7d]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
      </div>
    </div>
  );
}

type InteractionMode = 'drag' | 'e' | 'w' | 's' | 'n' | 'se' | 'sw' | 'ne' | 'nw' | null;

type WidgetAccentTone = 'blue' | 'indigo' | 'emerald' | 'navy' | 'violet' | 'sky' | 'teal';

const WIDGET_ACCENT_STYLES: Record<
  WidgetAccentTone,
  { strip: string; squircle: string; badge: string }
> = {
  blue: {
    strip: 'from-blue-500/85 via-sky-500/70 to-transparent',
    squircle: 'bg-blue-50/90 dark:bg-blue-500/15 border-blue-200/80 dark:border-blue-500/30 text-blue-600 dark:text-sky-400',
    badge: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300 border-blue-200/70 dark:border-blue-500/30',
  },
  indigo: {
    strip: 'from-indigo-500/85 via-blue-500/70 to-transparent',
    squircle: 'bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-200/80 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400',
    badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-500/30',
  },
  emerald: {
    strip: 'from-emerald-500/85 via-teal-500/70 to-transparent',
    squircle: 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-500/30',
  },
  navy: {
    strip: 'from-[#002e6d]/85 via-sky-500/70 to-transparent dark:from-sky-400/85 dark:via-indigo-400/70',
    squircle: 'bg-[#002e6d]/8 dark:bg-sky-500/15 border-[#002e6d]/20 dark:border-sky-500/30 text-[#002e6d] dark:text-sky-300',
    badge: 'bg-[#002e6d]/8 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 border-[#002e6d]/20 dark:border-sky-500/30',
  },
  violet: {
    strip: 'from-violet-500/85 via-purple-500/70 to-transparent',
    squircle: 'bg-violet-50/90 dark:bg-violet-500/15 border-violet-200/80 dark:border-violet-500/30 text-violet-600 dark:text-violet-400',
    badge: 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200/70 dark:border-violet-500/30',
  },
  sky: {
    strip: 'from-sky-500/85 via-cyan-500/70 to-transparent',
    squircle: 'bg-sky-50/90 dark:bg-sky-500/15 border-sky-200/80 dark:border-sky-500/30 text-sky-600 dark:text-sky-400',
    badge: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-500/30',
  },
  teal: {
    strip: 'from-teal-500/85 via-emerald-500/70 to-transparent',
    squircle: 'bg-teal-50/90 dark:bg-teal-500/15 border-teal-200/80 dark:border-teal-500/30 text-teal-600 dark:text-teal-400',
    badge: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200/70 dark:border-teal-500/30',
  },
};

const FreeformHomeWidget: React.FC<{
  id: WidgetKey;
  title: string;
  icon?: React.ReactNode;
  accentTone?: WidgetAccentTone;
  countBadge?: number | string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  rect: WidgetRect;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  onChangeRect: (next: WidgetRect) => void;
  onBringToFront: () => number;
  isOverlapping?: boolean;
  dragLabel: string;
  resizeLabel: string;
  children: React.ReactNode;
}> = ({
  id,
  title,
  icon,
  accentTone = 'blue',
  countBadge,
  headerLeft,
  headerRight,
  rect,
  canvasRef,
  onChangeRect,
  onBringToFront,
  isOverlapping = false,
  dragLabel,
  resizeLabel,
  children,
}) => {
  const accent = WIDGET_ACCENT_STYLES[accentTone];
  const [mode, setMode] = useState<InteractionMode>(null);

  const startInteraction = (nextMode: Exclude<InteractionMode, null>) => (e: React.PointerEvent<HTMLElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) return;
    if (nextMode === 'drag') {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, select, textarea')) return;
    }
    e.stopPropagation();
    e.preventDefault();
    const nextZ = onBringToFront();

    const startPointerX = e.clientX;
    const startPointerY = e.clientY;
    const startRect = { ...rect };
    const canvasW = canvasRef.current?.clientWidth || 1200;
    const canvasH = canvasRef.current?.clientHeight || 720;
    const cardEl = e.currentTarget.closest('.home-widget-card') as HTMLElement | null;
    const isSmoothMode =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-lg-mode') === 'smooth';

    const resolvedZ = Math.max(startRect.z, rect.z, nextZ);
    if (cardEl) cardEl.style.setProperty('--hw-z', String(resolvedZ));
    let latestRect: WidgetRect = { ...startRect, z: resolvedZ };
    let rafId = 0;
    let lastClientX = startPointerX;
    let currentTilt = 0;
    let targetTilt = 0;

    setMode(nextMode);

    const flushFrame = () => {
      rafId = 0;
      if (!cardEl) return;
      cardEl.style.setProperty('--hw-x', `${latestRect.x}px`);
      cardEl.style.setProperty('--hw-y', `${latestRect.y}px`);
      if (nextMode !== 'drag') {
        cardEl.style.setProperty('--hw-w', `${latestRect.w}px`);
        cardEl.style.setProperty('--hw-h', `${latestRect.h}px`);
      } else if (!isSmoothMode) {
        currentTilt += (targetTilt - currentTilt) * 0.18;
        targetTilt *= 0.72;
        if (Math.abs(currentTilt) < 0.02 && Math.abs(targetTilt) < 0.02) {
          currentTilt = 0;
        } else {
          rafId = window.requestAnimationFrame(flushFrame);
        }
        cardEl.style.setProperty('--hw-tilt', `${currentTilt.toFixed(2)}deg`);
      }
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startPointerX;
      const dy = ev.clientY - startPointerY;
      const stepX = ev.clientX - lastClientX;
      lastClientX = ev.clientX;

      let { x, y, w, h } = startRect;

      if (nextMode === 'drag') {
        x = Math.max(0, Math.min(Math.max(0, canvasW - startRect.w), Math.round(startRect.x + dx)));
        y = Math.max(0, Math.min(Math.max(0, canvasH - startRect.h), Math.round(startRect.y + dy)));
        if (!isSmoothMode) {
          targetTilt = Math.max(-0.55, Math.min(0.55, stepX * 0.04));
        }
      } else {
        if (nextMode === 'e' || nextMode === 'se' || nextMode === 'ne') {
          w = Math.max(MIN_WIDGET_W, Math.min(canvasW - startRect.x, Math.round(startRect.w + dx)));
        }
        if (nextMode === 'w' || nextMode === 'sw' || nextMode === 'nw') {
          const maxLeft = startRect.x + startRect.w - MIN_WIDGET_W;
          const nextX = Math.max(0, Math.min(maxLeft, Math.round(startRect.x + dx)));
          w = startRect.w + (startRect.x - nextX);
          x = nextX;
        }
        if (nextMode === 's' || nextMode === 'se' || nextMode === 'sw') {
          h = Math.max(MIN_WIDGET_H, Math.min(canvasH - startRect.y, Math.round(startRect.h + dy)));
        }
        if (nextMode === 'n' || nextMode === 'ne' || nextMode === 'nw') {
          const maxTop = startRect.y + startRect.h - MIN_WIDGET_H;
          const nextY = Math.max(0, Math.min(maxTop, Math.round(startRect.y + dy)));
          h = startRect.h + (startRect.y - nextY);
          y = nextY;
        }
      }

      latestRect = { ...startRect, x, y, w, h, z: resolvedZ };
      if (!rafId) {
        rafId = window.requestAnimationFrame(flushFrame);
      }
    };

    const onUp = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      cardEl?.style.setProperty('--hw-tilt', '0deg');
      setMode(null);
      onChangeRect(latestRect);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const style = {
    '--hw-x': `${rect.x}px`,
    '--hw-y': `${rect.y}px`,
    '--hw-w': `${rect.w}px`,
    '--hw-h': `${rect.h}px`,
    '--hw-z': rect.z,
  } as React.CSSProperties;

  return (
    <section
      data-widget-id={id}
      data-overlapping={isOverlapping || mode !== null ? 'true' : undefined}
      style={style}
      onPointerDown={() => {
        if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
          onBringToFront();
        }
      }}
      className={`home-widget-card group relative overflow-hidden card-hub rounded-[14px] p-3.5 xl:p-4 grid grid-rows-[auto_minmax(0,1fr)] gap-2.5 min-w-0 ${
        mode !== null
          ? 'hw-dragging-elastic ring-2 ring-[#002e6d]/70 dark:ring-[#4eb648]/75 shadow-2xl select-none'
          : ''
      }`}
    >
      <div
        onPointerDown={startInteraction('drag')}
        title={dragLabel}
        className="hw-widget-header grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 min-w-0 pb-2.5 border-b border-slate-200/80 dark:border-slate-700/60 xl:cursor-grab xl:active:cursor-grabbing"
      >
        {headerLeft ? (
          headerLeft
        ) : (
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2 min-w-0 max-w-full overflow-hidden">
            {icon && (
              <span aria-hidden="true" className="grid place-items-center shrink-0 text-[#002e6d] dark:text-sky-300">
                {icon}
              </span>
            )}
            <h2 className="min-w-0 truncate leading-tight text-[13.5px] xl:text-[14px] font-bold text-slate-900 dark:text-white">
              {title}
            </h2>
            {countBadge !== undefined && (
              <span
                className={`hw-count-badge inline-grid place-items-center px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums shrink-0 ${accent.badge}`}
              >
                {countBadge}
              </span>
            )}
          </div>
        )}
        <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
          {headerRight}
        </div>
      </div>
      <div className="min-w-0 min-h-0 overflow-hidden">{children}</div>

      {/* Desktop xl: 4 edges + 4 invisible corners for completely freeform scaling */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
        onPointerDown={startInteraction('e')}
        className="hidden xl:block absolute top-3 bottom-3 right-0 z-10 w-1.5 cursor-ew-resize rounded-r-[14px]"
      />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
        onPointerDown={startInteraction('w')}
        className="hidden xl:block absolute top-3 bottom-3 left-0 z-10 w-1.5 cursor-ew-resize rounded-l-[14px]"
      />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={resizeLabel}
        onPointerDown={startInteraction('s')}
        className="hidden xl:block absolute left-3 right-3 bottom-0 z-10 h-1.5 cursor-ns-resize rounded-b-[14px]"
      />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={resizeLabel}
        onPointerDown={startInteraction('n')}
        className="hidden xl:block absolute left-3 right-3 top-0 z-10 h-1.5 cursor-ns-resize rounded-t-[14px]"
      />
      <div
        role="separator"
        data-resize-corner="se"
        aria-label={resizeLabel}
        title={resizeLabel}
        onPointerDown={startInteraction('se')}
        className="hidden xl:block absolute right-0 bottom-0 z-20 w-3.5 h-3.5 cursor-nwse-resize"
      />
      <div
        role="separator"
        data-resize-corner="sw"
        aria-label={resizeLabel}
        title={resizeLabel}
        onPointerDown={startInteraction('sw')}
        className="hidden xl:block absolute left-0 bottom-0 z-20 w-3.5 h-3.5 cursor-nesw-resize"
      />
      <div
        role="separator"
        data-resize-corner="ne"
        aria-label={resizeLabel}
        title={resizeLabel}
        onPointerDown={startInteraction('ne')}
        className="hidden xl:block absolute right-0 top-0 z-20 w-3.5 h-3.5 cursor-nesw-resize"
      />
      <div
        role="separator"
        data-resize-corner="nw"
        aria-label={resizeLabel}
        title={resizeLabel}
        onPointerDown={startInteraction('nw')}
        className="hidden xl:block absolute left-0 top-0 z-20 w-3.5 h-3.5 cursor-nwse-resize"
      />
    </section>
  );
};

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const { t, lang } = useTranslation();
  const isEn = lang === 'en';

  const { tasks, refetch: refetchTasks } = useTasks(true);
  const workspace = useWorkspaceData({ includeAssets: false });
  const { enrichedTracks } = useSidebarTrackingData();
  const canViewDashboard = canViewTeamManagement(profile);
  const canFilterAllDepartments = isAdmin(profile) || isGlobalManager(profile);
  const [deptFilter] = useState<string>('');
  const [statusFilter] = useState<string>('all');
  const perfModel = useHomePerformanceState(canViewDashboard, statusFilter);
  const [picFilter] = useState<string>('all');
  const [calendarFilter] = useState<string>('all');
  const [customStart] = useState<string>('');
  const [customEnd] = useState<string>('');
  const [expandedMemberDepts, setExpandedMemberDepts] = useState<Record<string, boolean>>({});

  const [assignedTab, setAssignedTab] = useState<AssignedTab>('week');
  const [mineTab, setMineTab] = useState<MineTab>('upcoming');

  // Sync My Tasks & Tasks I Assigned sub-tabs when top Status / Dates filters change
  useEffect(() => {
    if (statusFilter === 'done') {
      setAssignedTab('done');
      setMineTab('done');
    } else if (statusFilter === 'overdue') {
      setAssignedTab('overdue');
      setMineTab('overdue');
    } else if (statusFilter === 'open') {
      setAssignedTab((prev) => (prev === 'done' ? 'upcoming' : prev));
      setMineTab((prev) => (prev === 'done' ? 'upcoming' : prev));
    }
  }, [statusFilter]);

  useEffect(() => {
    if (calendarFilter === 'this_week' || calendarFilter === 'week') {
      setAssignedTab('week');
      setMineTab((prev) => (prev === 'done' ? 'upcoming' : prev));
    } else if (calendarFilter === 'overdue') {
      setAssignedTab('overdue');
      setMineTab('overdue');
    } else if (calendarFilter !== 'all') {
      setAssignedTab((prev) => (prev === 'done' ? 'upcoming' : prev));
      setMineTab((prev) => (prev === 'done' ? 'upcoming' : prev));
    }
  }, [calendarFilter]);

  const prevScopeFilterRef = useRef<string>('|all');
  const prevDateFilterRef = useRef<string>('all||');
  const setPerfActiveId = perfModel.setActiveId;
  const setPerfRange = perfModel.setRange;
  const setPerfCustomStart = perfModel.setCustomStart;
  const setPerfCustomEnd = perfModel.setCustomEnd;

  // Sync performance widgets (Staff Spotlight / Completion / Accelerate) only when top PIC / Department filter changes
  useEffect(() => {
    if (!canViewDashboard) return;
    const scopeKey = `${deptFilter}|${picFilter}`;
    if (prevScopeFilterRef.current === scopeKey) return;
    prevScopeFilterRef.current = scopeKey;

    if (picFilter !== 'all' && picFilter !== 'unassigned') {
      const targetUserId = picFilter === 'me' ? String(profile?.id || '') : String(picFilter);
      if (targetUserId) {
        setPerfActiveId(`user-${targetUserId}`);
        return;
      }
    }
    if (canFilterAllDepartments && deptFilter) {
      setPerfActiveId(`dept-${deptFilter}`);
      return;
    }
    const ownDept = isDepartmentLeader(profile) ? profile?.department_id : null;
    setPerfActiveId(ownDept ? `dept-${ownDept}` : 's1');
  }, [deptFilter, picFilter, profile, canViewDashboard, canFilterAllDepartments, setPerfActiveId]);

  // Sync performance widgets date range only when top Dates filter changes (using local timezone getTodayIso)
  useEffect(() => {
    if (!canViewDashboard) return;
    const dateKey = `${calendarFilter}|${customStart}|${customEnd}`;
    if (prevDateFilterRef.current === dateKey) return;
    prevDateFilterRef.current = dateKey;

    if (calendarFilter === 'custom' && customStart && customEnd) {
      setPerfRange('custom');
      setPerfCustomStart(customStart);
      setPerfCustomEnd(customEnd);
    } else if (calendarFilter === 'today') {
      const todayStr = getTodayIso();
      setPerfRange('custom');
      setPerfCustomStart(todayStr);
      setPerfCustomEnd(todayStr);
    } else if (calendarFilter === 'this_month') {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const lastDay = String(new Date(y, now.getMonth() + 1, 0).getDate()).padStart(2, '0');
      setPerfRange('custom');
      setPerfCustomStart(`${y}-${m}-01`);
      setPerfCustomEnd(`${y}-${m}-${lastDay}`);
    } else if (calendarFilter === 'this_week' || calendarFilter === 'week' || calendarFilter === 'all') {
      setPerfRange('weekly');
    }
  }, [calendarFilter, customStart, customEnd, canViewDashboard, setPerfRange, setPerfCustomStart, setPerfCustomEnd]);

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const customizeAnchorRef = useRef<HTMLDivElement>(null);
  const customizePanelRef = useRef<HTMLDivElement>(null);

  // Persistent Detail Drawer (Task / Subtask / Project / Campaign)
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [parentDrawer, setParentDrawer] = useState<{
    kind: 'project' | 'campaign';
    id: string;
    name?: string;
  } | null>(null);
  const detailDrawerOpen = Boolean(parentDrawer || selectedTask);
  const detailDrawerRef = useRef<HTMLDivElement>(null);
  const [drawerResizing, setDrawerResizing] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(() => {
    try {
      const saved = Number(
        localStorage.getItem('project_detail_panel_width') ||
          localStorage.getItem('task_detail_panel_width')
      );
      return saved >= 420 && saved <= 960 ? saved : 540;
    } catch {
      return 540;
    }
  });

  useEffect(() => {
    if (!drawerResizing) return;
    const handleMove = (e: MouseEvent) => {
      const next = Math.max(420, Math.min(960, Math.min(window.innerWidth - 64, window.innerWidth - e.clientX)));
      setDrawerWidth(next);
      try {
        localStorage.setItem('project_detail_panel_width', String(Math.round(next)));
      } catch {
        // ignore
      }
    };
    const handleUp = () => setDrawerResizing(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [drawerResizing]);

  const closeDetailDrawer = () => {
    setParentDrawer(null);
    setSelectedTask(null);
  };

  useSmartDrawerOutsideClose({
    isOpen: detailDrawerOpen,
    disabled: drawerResizing,
    drawerRef: detailDrawerRef,
    onClose: closeDetailDrawer,
  });

  const openTaskInDrawer = (nextTask: any) => {
    setParentDrawer(null);
    setSelectedTask(nextTask);
  };

  const [overviewQuickEdit, setOverviewQuickEdit] = useState<{
    task: Task;
    field: 'status' | 'title' | 'assignee' | 'due';
    anchorEl: HTMLElement | null;
  } | null>(null);
  const overviewAnchorRef = useRef<HTMLElement | null>(null);
  overviewAnchorRef.current = overviewQuickEdit?.anchorEl || null;

  const canQuickEditOverviewTask = (task: Task) => {
    if (!profile) return false;
    if (isAdmin(profile) || isGlobalManager(profile) || isDepartmentLeader(profile)) return true;
    const myId = Number(profile.id);
    return Number(task.created_by) === myId || Number(task.assignee_id) === myId;
  };

  const applyOverviewTaskPatch = async (task: Task, patch: Record<string, unknown>, successMsg: string) => {
    const idStr = String(task.id);
    const isPs = idStr.startsWith('ps-');
    const isCs = idStr.startsWith('cs-');
    const table = isCs ? 'campaign_subtasks' : isPs ? 'project_subtasks' : 'tasks';
    const rawId = isPs || isCs ? idStr.slice(3) : idStr;
    const { error } = await supabase.from(table).update(patch).eq('id', rawId);
    if (error) {
      toast.error(isEn ? 'Failed to update task' : 'Lỗi cập nhật công việc');
      return;
    }
    refreshHomeData();
    toast.success(successMsg);
  };

  const refreshHomeData = () => {
    void refetchTasks();
    void workspace.refetch();
  };
  const [activityDensity, setActivityDensity] = useState<ActivityDensity>(() => {
    try {
      const saved = localStorage.getItem('kcoffee.activity_history.density');
      return saved === 'detailed' ? 'detailed' : 'compact';
    } catch {
      return 'compact';
    }
  });
  const toggleActivityDensity = () => {
    setActivityDensity((prev) => {
      const next: ActivityDensity = prev === 'compact' ? 'detailed' : 'compact';
      try {
        localStorage.setItem('kcoffee.activity_history.density', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const storageVisibleKey = `kcoffee.home.widgets_v2.${profile?.id || 'anon'}`;
  const storageOrderKey = `kcoffee.home.widget_order.${profile?.id || 'anon'}`;
  const storageFreeformKey = `kcoffee.home.freeform_v4.${profile?.id || 'anon'}`;
  const canvasRef = useRef<HTMLDivElement>(null);
  const hasCustomLayoutRef = useRef(false);

  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? Math.max(960, window.innerWidth - 320) : 1120,
    h: typeof window !== 'undefined' ? Math.max(520, window.innerHeight - 150) : 680,
  }));

  const [widgetRatios, setWidgetRatios] = useState<Record<WidgetKey, WidgetRatioRect>>(() => {
    const fallback = buildDefaultRatios(canViewDashboard);
    try {
      const raw = localStorage.getItem(storageFreeformKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<WidgetKey, Partial<WidgetRatioRect>>>;
        if (parsed && typeof parsed === 'object') {
          hasCustomLayoutRef.current = true;
          ALL_WIDGETS.forEach((key) => {
            const item = parsed[key];
            if (
              item &&
              typeof item.rx === 'number' &&
              typeof item.ry === 'number' &&
              typeof item.rw === 'number' &&
              typeof item.rh === 'number'
            ) {
              fallback[key] = {
                rx: Math.max(0, Math.min(0.95, item.rx)),
                ry: Math.max(0, Math.min(0.95, item.ry)),
                rw: Math.max(0.08, Math.min(1, item.rw)),
                rh: Math.max(0.12, Math.min(1, item.rh)),
                z: typeof item.z === 'number' ? item.z : fallback[key].z,
              };
            }
          });
        }
      }
    } catch {
      // ignore
    }
    return fallback;
  });

  const [visibleWidgets, setVisibleWidgets] = useState<WidgetKey[]>(() => {
    try {
      const raw = localStorage.getItem(storageVisibleKey);
      if (raw) {
        const parsed = JSON.parse(raw) as WidgetKey[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter((k): k is WidgetKey => ALL_WIDGETS.includes(k));
        }
      }
    } catch {
      // ignore storage errors
    }
    return canViewDashboard ? [...DEFAULT_PERF_VISIBLE] : [...DEFAULT_BASIC_VISIBLE];
  });

  const [widgetOrder] = useState<WidgetKey[]>(() => {
    try {
      const raw = localStorage.getItem(storageOrderKey);
      if (raw) {
        const parsed = JSON.parse(raw) as WidgetKey[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((k): k is WidgetKey => ALL_WIDGETS.includes(k));
          const missing = ALL_WIDGETS.filter((k) => !valid.includes(k));
          return [...valid, ...missing];
        }
      }
    } catch {
      // ignore storage errors
    }
    return [...DEFAULT_WIDGET_ORDER];
  });

  // Track live canvasSize via ResizeObserver so all relative ratios scale 1:1 without ever overflowing
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w >= 400 && h >= 300) {
        setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!hasCustomLayoutRef.current) return;
    try {
      localStorage.setItem(storageFreeformKey, JSON.stringify(widgetRatios));
    } catch {
      // ignore
    }
  }, [storageFreeformKey, widgetRatios]);

  useEffect(() => {
    try {
      localStorage.setItem(storageVisibleKey, JSON.stringify(visibleWidgets));
    } catch {
      // ignore
    }
  }, [storageVisibleKey, visibleWidgets]);

  const toggleWidget = (key: WidgetKey) => {
    setVisibleWidgets((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const bringToFront = (key: WidgetKey): number => {
    const currentMax = Object.values(widgetRatios).reduce((acc, r) => Math.max(acc, r.z), 1);
    const curZ = widgetRatios[key]?.z ?? 1;
    const nextZ = curZ >= currentMax ? currentMax + 1 : currentMax + 1;
    setWidgetRatios((prev) => {
      const maxZ = Object.values(prev).reduce((acc, r) => Math.max(acc, r.z), 1);
      const cur = prev[key];
      if (!cur) return prev;
      const targetZ = Math.max(maxZ + 1, nextZ);
      return { ...prev, [key]: { ...cur, z: targetZ } };
    });
    return nextZ;
  };

  const handleChangeRect = (key: WidgetKey, next: WidgetRect) => {
    hasCustomLayoutRef.current = true;
    const cw = Math.max(1, canvasSize.w);
    const ch = Math.max(1, canvasSize.h);
    setWidgetRatios((prev) => ({
      ...prev,
      [key]: {
        rx: Math.max(0, Math.min(1, next.x / cw)),
        ry: Math.max(0, Math.min(1, next.y / ch)),
        rw: Math.max(0.05, Math.min(1, next.w / cw)),
        rh: Math.max(0.05, Math.min(1, next.h / ch)),
        z: Math.max(prev[key]?.z ?? 1, next.z),
      },
    }));
  };

  const resetLayout = () => {
    hasCustomLayoutRef.current = false;
    try {
      localStorage.removeItem(storageFreeformKey);
    } catch {
      // ignore
    }
    setWidgetRatios(buildDefaultRatios(canViewDashboard));
    setVisibleWidgets(canViewDashboard ? [...DEFAULT_PERF_VISIBLE] : [...DEFAULT_BASIC_VISIBLE]);
  };

  const todayIso = useMemo(() => getTodayIso(), []);
  const weekEndIso = useMemo(() => shiftDaysIso(6), []);

  const assignedTasks = useMemo(() => {
    if (!profile?.id) return [];
    const uid = String(profile.id);
    return tasks.filter(
      (t) => String(t.created_by) === uid && Boolean(t.assignee_id) && String(t.assignee_id) !== uid
    );
  }, [tasks, profile?.id]);

  const myTasks = useMemo(() => {
    if (!profile?.id) return [];
    const uid = String(profile.id);
    return tasks.filter((t) => String(t.assignee_id) === uid);
  }, [tasks, profile?.id]);

  const doneMineCount = useMemo(() => myTasks.filter(isTaskDone).length, [myTasks]);

  const userDeptById = useMemo(() => {
    const map = new Map<string, string>();
    workspace.users.forEach((u) => {
      if (u.department_id) map.set(String(u.id), String(u.department_id));
    });
    return map;
  }, [workspace.users]);

  const matchesHomeTaskFilters = useMemo(() => {
    const targetPicId = picFilter === 'me' ? String(profile?.id || '') : picFilter;
    return (t: Task) => {
      if (canFilterAllDepartments && Boolean(deptFilter)) {
        const assigneeDept = t.assignee_id ? userDeptById.get(String(t.assignee_id)) : undefined;
        const taskDept = t.department_id ? String(t.department_id) : assigneeDept;
        if (taskDept !== deptFilter) return false;
      }
      if (statusFilter === 'open' && isTaskDone(t)) return false;
      if (statusFilter === 'done' && !isTaskDone(t)) return false;
      if (statusFilter === 'overdue') {
        const due = t.due_date?.slice(0, 10) || '';
        if (isTaskDone(t) || !due || due >= todayIso) return false;
      }
      if (picFilter !== 'all') {
        if (picFilter === 'unassigned') {
          if (t.assignee_id) return false;
        } else if (String(t.assignee_id || '') !== targetPicId) {
          return false;
        }
      }
      if (calendarFilter !== 'all') {
        if (
          !checkDateMatch(
            t.start_date || t.due_date || null,
            t.due_date || null,
            calendarFilter,
            customStart,
            customEnd,
            isTaskDone(t)
          )
        ) {
          return false;
        }
      }
      return true;
    };
  }, [
    canFilterAllDepartments,
    deptFilter,
    statusFilter,
    picFilter,
    calendarFilter,
    customStart,
    customEnd,
    profile?.id,
    todayIso,
    userDeptById,
  ]);

  const filteredAssigned = useMemo(() => {
    return assignedTasks
      .filter((t) => {
        if (!matchesHomeTaskFilters(t)) return false;
        const due = t.due_date?.slice(0, 10) || '';
        if (assignedTab === 'done') return isTaskDone(t);
        if (isTaskDone(t)) return false;
        if (assignedTab === 'overdue') return Boolean(due && due < todayIso);
        if (assignedTab === 'week') return Boolean(due && due >= todayIso && due <= weekEndIso);
        return !due || due >= todayIso;
      })
      .slice(0, 10);
  }, [assignedTasks, assignedTab, todayIso, weekEndIso, matchesHomeTaskFilters]);

  const filteredMine = useMemo(() => {
    return myTasks
      .filter((t) => {
        if (!matchesHomeTaskFilters(t)) return false;
        const due = t.due_date?.slice(0, 10) || '';
        if (mineTab === 'done') return isTaskDone(t);
        if (isTaskDone(t)) return false;
        if (mineTab === 'overdue') return Boolean(due && due < todayIso);
        return !due || due >= todayIso;
      })
      .slice(0, 10);
  }, [myTasks, mineTab, todayIso, matchesHomeTaskFilters]);

  const featuredTracks = useMemo(() => {
    const targetPicId = picFilter === 'me' ? String(profile?.id || '') : picFilter;
    return enrichedTracks.filter((tr) => {
      const track = tr.track;
      const done = track.status === 'done' || track.status === 'completed';
      if (canFilterAllDepartments && Boolean(deptFilter)) {
        const directDept = track.department_id ? String(track.department_id) : '';
        const picDeptMatch = (track.pics || []).some((p: any) => userDeptById.get(String(p.id)) === deptFilter);
        if (directDept !== deptFilter && !picDeptMatch) return false;
      }
      if (statusFilter === 'done' && !done) return false;
      if (statusFilter === 'open' && done) return false;
      if (statusFilter === 'overdue') {
        const end = track.due_date ? String(track.due_date).slice(0, 10) : '';
        if (done || !end || end >= todayIso) return false;
      }
      if (picFilter !== 'all') {
        const allPics = [...(track.pics || []), ...(track.sub_pics || [])].map((p: any) => String(p.id));
        if (picFilter === 'unassigned') {
          if (allPics.length > 0) return false;
        } else if (!allPics.includes(targetPicId)) {
          return false;
        }
      }
      if (calendarFilter !== 'all') {
        if (
          !checkDateMatch(
            track.start_date || null,
            track.due_date || null,
            calendarFilter,
            customStart,
            customEnd,
            done
          )
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    enrichedTracks,
    canFilterAllDepartments,
    deptFilter,
    statusFilter,
    picFilter,
    calendarFilter,
    customStart,
    customEnd,
    profile?.id,
    todayIso,
    userDeptById,
  ]);

  const [projectKindFilter, setProjectKindFilter] = useState<'all' | 'project' | 'campaign'>('all');
  const projectTracksCount = useMemo(
    () => featuredTracks.filter((tr) => tr.kind === 'project').length,
    [featuredTracks]
  );
  const campaignTracksCount = useMemo(
    () => featuredTracks.filter((tr) => tr.kind === 'campaign').length,
    [featuredTracks]
  );
  const visibleFeaturedTracks = useMemo(
    () => (projectKindFilter === 'all' ? featuredTracks : featuredTracks.filter((tr) => tr.kind === projectKindFilter)),
    [featuredTracks, projectKindFilter]
  );

  const activeMembers = useMemo(() => {
    const targetPicId = picFilter === 'me' ? String(profile?.id || '') : picFilter;
    return workspace.users
      .filter((member) => {
        if (canFilterAllDepartments && Boolean(deptFilter) && String(member.department_id || '') !== deptFilter) {
          return false;
        }
        if (picFilter !== 'all' && picFilter !== 'unassigned' && String(member.id) !== targetPicId) {
          return false;
        }
        return true;
      });
  }, [workspace.users, canFilterAllDepartments, deptFilter, picFilter, profile?.id]);

  const groupedMembersByDept = useMemo(() => {
    const deptOrder = new Map<string, number>();
    workspace.departments.forEach((d, idx) => deptOrder.set(String(d.id), idx));

    const groups = new Map<string, { key: string; name: string; order: number; members: typeof activeMembers }>();
    activeMembers.forEach((member) => {
      const hasDept = Boolean(member.department_id || member.department?.name);
      const key = hasDept
        ? `dept:${String(member.department_id || member.department?.name)}`
        : `role:${String(member.role || 'other')}`;
      const name = member.department?.name
        || (member.role ? String(member.role).toUpperCase() : (isEn ? 'Other' : 'Khác'));
      const order = member.department_id && deptOrder.has(String(member.department_id))
        ? deptOrder.get(String(member.department_id))!
        : 999;

      const existing = groups.get(key);
      if (existing) {
        existing.members.push(member);
      } else {
        groups.set(key, { key, name, order, members: [member] });
      }
    });

    return Array.from(groups.values()).sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.name.localeCompare(b.name);
    });
  }, [activeMembers, workspace.departments, isEn]);

  const userById = useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatar_url?: string | null }>();
    workspace.users.forEach((u) => map.set(String(u.id), u));
    return map;
  }, [workspace.users]);

  const phaseNameById = useMemo(() => {
    const map = new Map<string, string>();
    enrichedTracks.forEach((tr) => {
      tr.track.phases?.forEach((ph) => {
        if (ph.id && ph.title) map.set(String(ph.id), ph.title);
      });
    });
    return map;
  }, [enrichedTracks]);

  const renderTaskRow = (task: Task) => {
    const done = isTaskDone(task);
    const due = formatDueShort(task.due_date);
    const isOverdue = Boolean(task.due_date && task.due_date.slice(0, 10) < todayIso && !done);
    const isCampaign = Boolean(task.campaign_id || task.campaign?.name);
    const parentLabel = isCampaign
      ? task.campaign?.name || 'Campaign'
      : task.project?.name || (task.project_id ? 'Project' : '');
    const phaseLabel = task.workflow_phase_id ? phaseNameById.get(String(task.workflow_phase_id)) || '' : '';

    const primaryPic = task.assignee?.name
      ? { id: String(task.assignee.id || task.assignee_id || ''), name: task.assignee.name, avatar_url: task.assignee.avatar_url }
      : task.assignee_id
      ? userById.get(String(task.assignee_id))
      : undefined;

    const subPics = Array.from(new Set([
      ...((((task as any)?.custom_fields?.assignee_ids as (string | number)[]) || []).map(String)),
      ...((task.parent_pic_ids || []).map(String)),
    ]))
      .filter((id) => id && id !== String(task.assignee_id || ''))
      .map((id) => userById.get(id))
      .filter((u): u is { id: string; name: string; avatar_url?: string | null } => Boolean(u))
      .slice(0, 2);

    const canQuick = canQuickEditOverviewTask(task);
    const normalizedStatus = String(task.status || 'todo').toLowerCase();
    const rowStatusBorderClass = done
      ? 'border-emerald-300/80 dark:border-emerald-500/45'
      : isOverdue
      ? 'border-rose-300/85 dark:border-rose-500/45'
      : normalizedStatus === 'pending_approval' || normalizedStatus === 'review'
      ? 'border-amber-300/85 dark:border-amber-500/45'
      : normalizedStatus === 'in_progress'
      ? 'border-sky-300/85 dark:border-sky-500/45'
      : 'border-slate-200/90 dark:border-slate-700/70';

    return (
      <div
        key={task.id}
        role="button"
        tabIndex={0}
        onClick={() => openTaskInDrawer(task)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openTaskInDrawer(task);
          }
        }}
        className={`hw-task-row w-full text-left py-2.5 px-2.5 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/55 border ${rowStatusBorderClass} hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs transition-all cursor-pointer`}
      >
        <div className="min-w-0 grid gap-1">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 min-w-0">
            <InlineDirectText
              value={task.title}
              canEdit={canQuick}
              disableOnMobile
              title={canQuick ? (isEn ? 'Click to edit title (Enter = Save, Esc = Cancel)' : 'Bấm để sửa nhanh tên (Enter = Lưu, Esc = Hủy)') : task.title}
              className={`text-xs font-semibold truncate max-w-full ${done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}
              inputClassName="text-xs font-semibold"
              onSave={(nextTitle) => applyOverviewTaskPatch(task, { title: nextTitle }, isEn ? 'Task title updated' : 'Đã cập nhật tên công việc')}
            />
            <button
              type="button"
              disabled={!canQuick}
              onClick={(e) => {
                if (!canQuick) return;
                e.stopPropagation();
                setOverviewQuickEdit({ task, field: 'status', anchorEl: e.currentTarget });
              }}
              title={canQuick ? (isEn ? 'Click to change status' : 'Bấm để đổi trạng thái') : undefined}
              className={`inline-grid place-items-center shrink-0 rounded-[5px] justify-self-end ${canQuick ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''}`}
            >
              <StatusBadge
                status={task.status}
                className="!text-[9.5px] !px-1.5 !py-0.5 !leading-tight !rounded-[5px] whitespace-nowrap"
              />
            </button>
          </div>
          {(parentLabel || phaseLabel) && (
            <div className="grid grid-cols-[minmax(0,auto)_minmax(0,auto)] justify-start items-center gap-1.5 min-w-0 max-w-full overflow-hidden">
              {parentLabel && (
                <span
                  className={`px-1.5 py-px rounded-[5px] text-[10px] font-bold whitespace-nowrap overflow-hidden crop-blur-edge min-w-0 max-w-full ${
                    isCampaign
                      ? 'bg-amber-100/80 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-violet-100/80 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300'
                  }`}
                >
                  {parentLabel}
                </span>
              )}
              {phaseLabel && (
                <span className="px-1.5 py-px rounded-[5px] text-[10px] font-semibold bg-sky-100/80 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 whitespace-nowrap overflow-hidden crop-blur-edge min-w-0 max-w-full">
                  {phaseLabel}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="hw-task-meta">
          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2 min-w-0 max-w-full overflow-hidden">
            {(primaryPic || subPics.length > 0) ? (
              <button
                type="button"
                disabled={!canQuick}
                onClick={(e) => {
                  if (!canQuick) return;
                  e.stopPropagation();
                  setOverviewQuickEdit({ task, field: 'assignee', anchorEl: e.currentTarget });
                }}
                title={canQuick ? (isEn ? 'Click to change assignee' : 'Bấm để đổi người thực hiện') : undefined}
                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0 ${canQuick ? 'cursor-pointer hover:ring-2 hover:ring-primary/20 rounded-full transition-all' : ''}`}
              >
                {primaryPic && (
                  <Avatar
                    src={primaryPic.avatar_url ?? undefined}
                    name={primaryPic.name}
                    className="w-5 h-5 text-[8.5px] ring-1 ring-white dark:ring-slate-900"
                  />
                )}
                {subPics.length > 0 && (
                  <>
                    <span className="text-[10px] text-slate-300 dark:text-slate-600">|</span>
                    <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5">
                      {subPics.map((sp) => (
                        <Avatar
                          key={sp.id}
                          src={sp.avatar_url ?? undefined}
                          name={sp.name}
                          className="w-5 h-5 text-[8.5px] ring-1 ring-white dark:ring-slate-900 opacity-90"
                        />
                      ))}
                    </div>
                  </>
                )}
              </button>
            ) : canQuick ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOverviewQuickEdit({ task, field: 'assignee', anchorEl: e.currentTarget });
                }}
                title={isEn ? 'Click to assign' : 'Bấm để giao người thực hiện'}
                className="text-[10px] font-semibold text-slate-400 hover:text-primary px-1.5 py-0.5 rounded-[5px] hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
              >
                + PIC
              </button>
            ) : null}

            {(due || canQuick) && (
              <button
                type="button"
                disabled={!canQuick}
                onClick={(e) => {
                  if (!canQuick) return;
                  e.stopPropagation();
                  setOverviewQuickEdit({ task, field: 'due', anchorEl: e.currentTarget });
                }}
                title={canQuick ? (isEn ? 'Click to change due date' : 'Bấm để đổi hạn chót') : undefined}
                className={`inline-grid grid-flow-col auto-cols-max items-center gap-1 text-[11px] font-semibold shrink-0 rounded-[5px] px-1 py-0.5 ${
                  canQuick ? 'cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors' : ''
                } ${
                  isOverdue
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <Clock size={11} />
                <span>{due || (isEn ? 'Set date' : 'Đặt ngày')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const widgetLabels: Record<WidgetKey, string> = {
    assigned: isEn ? 'Tasks I Assigned' : 'Việc tôi đã giao',
    mine: isEn ? 'My Tasks' : 'Việc của tôi',
    projects: isEn ? 'Projects & Campaigns' : 'Dự án & Chiến dịch',
    members: isEn ? 'Team Members' : 'Thành viên đội ngũ',
    guide: isEn ? 'K COFFEE Guide' : 'Hướng dẫn K COFFEE',
    staff_spotlight: isEn ? 'Staff Spotlight' : 'Thông tin Nhân sự',
    performance_charts: isEn ? 'Completion & Allocation' : 'Tiến độ & Biểu đồ phân bổ',
    activity_history: isEn ? 'Activity History' : 'Lịch sử hoạt động',
    upcoming_projects: isEn ? 'Upcoming Projects' : 'Dự án sắp đến hạn',
  };

  const orderedVisibleWidgets = useMemo(() => {
    const allowed = new Set<WidgetKey>(
      canViewDashboard ? [...ALL_WIDGETS] : [...BASIC_WIDGETS]
    );
    return widgetOrder.filter(
      (key) => allowed.has(key) && visibleWidgets.includes(key)
    );
  }, [widgetOrder, visibleWidgets, canViewDashboard]);

  const overlappingWidgetKeys = useMemo(() => {
    const set = new Set<WidgetKey>();
    const rects = orderedVisibleWidgets.map((k) => {
      const r = widgetRatios[k];
      return {
        k,
        x1: r.rx,
        y1: r.ry,
        x2: r.rx + r.rw,
        y2: r.ry + r.rh,
        z: r.z,
      };
    });
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlapX = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        const overlapY = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        if (overlapX > 0.004 && overlapY > 0.004) {
          if (a.z >= b.z) set.add(a.k);
          else set.add(b.k);
        }
      }
    }
    return set;
  }, [orderedVisibleWidgets, widgetRatios]);

  const dragLabel = isEn ? 'Drag to reorder widget' : 'Kéo để sắp xếp widget';
  const resizeLabel = isEn ? 'Drag edge or corner to resize widget' : 'Kéo cạnh hoặc góc để đổi kích thước widget';

  const renderWidget = (key: WidgetKey) => {
    const ratio = widgetRatios[key];
    const cw = canvasSize.w;
    const ch = canvasSize.h;
    const rawW = Math.max(140, Math.round(ratio.rw * cw));
    const rawH = Math.max(130, Math.round(ratio.rh * ch));
    const w = Math.min(rawW, cw);
    const h = Math.min(rawH, ch);
    const x = Math.max(0, Math.min(cw - w, Math.round(ratio.rx * cw)));
    const y = Math.max(0, Math.min(ch - h, Math.round(ratio.ry * ch)));
    const rect: WidgetRect = { x, y, w, h, z: ratio.z };
    const onChangeRect = (next: WidgetRect) => handleChangeRect(key, next);
    const onBringToFront = () => bringToFront(key);

    switch (key) {
      case 'assigned':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.assigned}
            icon={<Layers size={14} />}
            accentTone="navy"
            countBadge={filteredAssigned.length}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerRight={
              <button
                type="button"
                onClick={() => navigate('/tasks?action=new')}
                title={isEn ? 'Assign task' : 'Giao việc mới'}
                className="hw-action-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 h-7 px-2.5 rounded-[8px] text-[11px] font-semibold bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50 shadow-2xs transition-all cursor-pointer"
              >
                <Plus size={12} />
                <span className="hw-action-label">{isEn ? 'Assign task' : 'Giao việc mới'}</span>
              </button>
            }
          >
            <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-3 h-full min-h-0">
              <SlidingSubTabs
                value={assignedTab}
                onChange={setAssignedTab}
                options={[
                  { key: 'week', label: isEn ? 'This week' : 'Tuần này', tone: 'blue' },
                  { key: 'upcoming', label: isEn ? 'Upcoming' : 'Sắp tới', tone: 'sky' },
                  { key: 'overdue', label: isEn ? 'Overdue' : 'Quá hạn', tone: 'rose' },
                  { key: 'done', label: isEn ? 'Done' : 'Hoàn thành', tone: 'emerald' },
                ]}
              />
              <div className="overflow-y-auto pr-1 space-y-1.5">
                {filteredAssigned.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    {isEn ? 'No tasks in this view.' : 'Không có công việc trong mục này.'}
                  </p>
                ) : (
                  filteredAssigned.map(renderTaskRow)
                )}
              </div>
            </div>
          </FreeformHomeWidget>
        );

      case 'mine':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.mine}
            icon={<CheckSquare size={14} />}
            accentTone="navy"
            countBadge={filteredMine.length}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerRight={
              <button
                type="button"
                onClick={() => navigate('/my-tasks')}
                title={isEn ? 'Personal task' : 'Tạo việc cá nhân'}
                className="hw-action-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 h-7 px-2.5 rounded-[8px] text-[11px] font-semibold bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50 shadow-2xs transition-all cursor-pointer"
              >
                <Plus size={12} />
                <span className="hw-action-label">{isEn ? 'Personal task' : 'Tạo việc cá nhân'}</span>
              </button>
            }
          >
            <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-3 h-full min-h-0">
              <SlidingSubTabs
                value={mineTab}
                onChange={setMineTab}
                options={[
                  { key: 'upcoming', label: isEn ? 'Upcoming' : 'Sắp tới', tone: 'sky' },
                  { key: 'overdue', label: isEn ? 'Overdue' : 'Quá hạn', tone: 'rose' },
                  { key: 'done', label: isEn ? 'Done' : 'Hoàn thành', tone: 'emerald' },
                ]}
              />
              <div className="overflow-y-auto pr-1 space-y-1.5">
                {filteredMine.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    {isEn ? 'No tasks in this view.' : 'Không có công việc trong mục này.'}
                  </p>
                ) : (
                  filteredMine.map(renderTaskRow)
                )}
              </div>
            </div>
          </FreeformHomeWidget>
        );

      case 'projects':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.projects}
            icon={<FolderKanban size={14} />}
            accentTone="navy"
            countBadge={visibleFeaturedTracks.length}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerLeft={
              <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  data-scope-kind="project"
                  onClick={() => setProjectKindFilter((prev) => (prev === 'project' ? 'all' : 'project'))}
                  aria-pressed={projectKindFilter === 'project'}
                  className={`wf-scope-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 rounded-[8px] border px-2 py-1 text-[11.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    projectKindFilter === 'project'
                      ? 'bg-gradient-to-b from-violet-100/95 to-violet-200/80 text-violet-700 ring-1 ring-inset ring-violet-300/85 border-violet-300/80 dark:from-violet-500/35 dark:to-purple-500/20 dark:text-violet-100 dark:ring-violet-400/45 dark:border-violet-400/40 shadow-2xs'
                      : 'bg-violet-50/75 dark:bg-violet-500/10 border-violet-200/70 dark:border-violet-500/25 text-violet-700/85 dark:text-violet-300/90 hover:bg-violet-100/70 dark:hover:bg-violet-500/20'
                  }`}
                >
                  <FolderKanban size={13} className="shrink-0" />
                  <span>{isEn ? 'Projects' : 'Dự án'}</span>
                  <span
                    className={`inline-grid place-items-center px-1.5 py-px rounded-full text-[10.5px] font-bold tabular-nums leading-tight ${
                      projectKindFilter === 'project'
                        ? 'bg-violet-200/80 text-violet-800 dark:bg-white/15 dark:text-violet-100'
                        : 'bg-violet-100/90 dark:bg-violet-500/20 text-violet-700 dark:text-violet-200'
                    }`}
                  >
                    {projectTracksCount}
                  </span>
                </button>

                <button
                  type="button"
                  data-scope-kind="campaign"
                  onClick={() => setProjectKindFilter((prev) => (prev === 'campaign' ? 'all' : 'campaign'))}
                  aria-pressed={projectKindFilter === 'campaign'}
                  className={`wf-scope-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 rounded-[8px] border px-2 py-1 text-[11.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    projectKindFilter === 'campaign'
                      ? 'bg-gradient-to-b from-amber-100/95 to-amber-200/75 text-amber-800 ring-1 ring-inset ring-amber-300/85 border-amber-300/80 dark:from-amber-500/35 dark:to-orange-500/20 dark:text-amber-100 dark:ring-amber-300/45 dark:border-amber-300/40 shadow-2xs'
                      : 'bg-amber-50/75 dark:bg-amber-500/10 border-amber-200/70 dark:border-amber-500/25 text-amber-700/85 dark:text-amber-300/90 hover:bg-amber-100/70 dark:hover:bg-amber-500/20'
                  }`}
                >
                  <Megaphone size={13} className="shrink-0" />
                  <span>{isEn ? 'Campaigns' : 'Chiến dịch'}</span>
                  <span
                    className={`inline-grid place-items-center px-1.5 py-px rounded-full text-[10.5px] font-bold tabular-nums leading-tight ${
                      projectKindFilter === 'campaign'
                        ? 'bg-amber-200/85 text-amber-900 dark:bg-white/15 dark:text-amber-100'
                        : 'bg-amber-100/90 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200'
                    }`}
                  >
                    {campaignTracksCount}
                  </span>
                </button>
              </div>
            }
            headerRight={
              <button
                type="button"
                onClick={() => navigate('/projects?action=new')}
                title={isEn ? 'New project' : 'Tạo dự án mới'}
                aria-label={isEn ? 'New project' : 'Tạo dự án mới'}
                className="hw-action-btn w-7 h-7 p-0 grid place-items-center rounded-[8px] bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50 shadow-2xs transition-all cursor-pointer"
              >
                <Plus size={14} />
              </button>
            }
          >
            <div className="grid grid-rows-[minmax(0,1fr)] h-full min-h-0">
              <div className="hw-projects-grid content-start overflow-y-auto pr-1">
                {visibleFeaturedTracks.length === 0 ? (
                  <p className="col-span-full py-10 text-center text-xs text-slate-400">
                    {isEn ? 'No active projects or campaigns.' : 'Chưa có dự án hoặc chiến dịch.'}
                  </p>
                ) : (
                  visibleFeaturedTracks.map((tr) => {
                    const pics = (tr.track.pics || []).slice(0, 2);
                    const subPics = (tr.track.sub_pics || []).slice(0, 2);
                    return (
                      <button
                        key={tr.key}
                        type="button"
                        onClick={() => {
                          setSelectedTask(null);
                          setParentDrawer({
                            kind: tr.kind,
                            id: String(tr.track.entity_id),
                            name: tr.name,
                          });
                        }}
                        className="text-left p-3 rounded-[10px] bg-slate-50/85 dark:bg-slate-800/55 border border-slate-200/80 dark:border-slate-700/65 hover:bg-white dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 hover:shadow-xs grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 transition-all cursor-pointer"
                      >
                        <span
                          className={`w-7 h-7 rounded-[8px] grid place-items-center shrink-0 ${
                            tr.kind === 'campaign'
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-500'
                              : 'bg-violet-50 dark:bg-violet-500/15 text-violet-500'
                          }`}
                        >
                          {tr.kind === 'campaign' ? <Megaphone size={14} /> : <FolderKanban size={14} />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {tr.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tr.openCount} {isEn ? 'open' : 'đang mở'} · {tr.doneCount} {isEn ? 'done' : 'xong'}
                          </p>
                        </div>
                        {(pics.length > 0 || subPics.length > 0) && (
                          <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
                            <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5">
                              {pics.map((p) => (
                                <Avatar
                                  key={p.id}
                                  src={p.avatar_url ?? undefined}
                                  name={p.name}
                                  className="w-5 h-5 text-[8.5px] ring-1 ring-white dark:ring-slate-900"
                                />
                              ))}
                            </div>
                            {subPics.length > 0 && (
                              <>
                                <span className="text-[10px] text-slate-300 dark:text-slate-600">|</span>
                                <div className="inline-grid grid-flow-col auto-cols-max -space-x-1.5">
                                  {subPics.map((sp) => (
                                    <Avatar
                                      key={sp.id}
                                      src={sp.avatar_url ?? undefined}
                                      name={sp.name}
                                      className="w-5 h-5 text-[8.5px] ring-1 ring-white dark:ring-slate-900 opacity-90"
                                    />
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </FreeformHomeWidget>
        );

      case 'members':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.members}
            icon={<Users size={14} />}
            accentTone="navy"
            countBadge={activeMembers.length}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerRight={
              <button
                type="button"
                onClick={() => navigate('/members')}
                title={isEn ? 'Directory' : 'Danh sách'}
                className="hw-action-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 h-7 px-2.5 rounded-[8px] text-[11px] font-semibold bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50 shadow-2xs transition-all cursor-pointer"
              >
                <Users size={12} />
                <span className="hw-action-label">{isEn ? 'Directory' : 'Danh sách'}</span>
              </button>
            }
          >
            <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-2 h-full min-h-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? `Tracking ${workspace.users.length} members in K COFFEE workspace.`
                  : `Theo dõi ${workspace.users.length} nhân sự tham gia không gian K COFFEE.`}
              </p>
              <div className="overflow-y-auto pr-1 space-y-2">
                {groupedMembersByDept.map((group) => {
                  const isExpanded =
                    Boolean(deptFilter) ||
                    picFilter !== 'all' ||
                    Boolean(expandedMemberDepts[group.key]);

                  return (
                    <div
                      key={group.key}
                      className="rounded-[10px] border border-slate-200/80 dark:border-slate-700/65 bg-slate-50/55 dark:bg-slate-800/35 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMemberDepts((prev) => ({
                            ...prev,
                            [group.key]: !isExpanded,
                          }))
                        }
                        aria-expanded={isExpanded}
                        className="w-full px-2.5 py-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-left hover:bg-white/75 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                      >
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                          {group.name}{' '}
                          <span className="font-semibold text-slate-400 dark:text-slate-400">
                            ({group.members.length} PIC)
                          </span>
                        </span>
                        <ChevronRight
                          size={13}
                          className={`text-slate-400 dark:text-slate-400 transition-transform duration-200 ${
                            isExpanded ? 'rotate-90' : ''
                          }`}
                        />
                      </button>

                      {isExpanded && (
                        <div className="px-2 pb-2 pt-0.5 space-y-1.5 border-t border-slate-200/60 dark:border-slate-700/50">
                          {group.members.map((member) => {
                            const memberActiveTasks = tasks
                              .filter((t) => String(t.assignee_id) === String(member.id) && !isTaskDone(t))
                              .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
                            const previewTasks = memberActiveTasks.slice(0, 2);

                            return (
                              <div
                                key={member.id}
                                className="hw-member-row p-2.5 rounded-[10px] bg-white/85 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/65 hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs transition-all"
                              >
                                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-w-0">
                                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 min-w-0">
                                    <Avatar src={member.avatar_url ?? undefined} name={member.name} className="w-7 h-7 text-[10px]" />
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                        {member.name}
                                      </p>
                                      <p className="text-[11px] text-slate-400 truncate">
                                        {member.department?.name || member.role || ''}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="hw-member-badge px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-sky-500/15 text-[#002e6d] dark:text-sky-300 whitespace-nowrap">
                                    {memberActiveTasks.length} {isEn ? 'active' : 'đang mở'}
                                  </span>
                                </div>
                                {previewTasks.length > 0 && (
                                  <div className="hw-member-tasks grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-1.5">
                                    {previewTasks.map((pt) => (
                                      <button
                                        key={pt.id}
                                        type="button"
                                        onClick={() => openTaskInDrawer(pt)}
                                        title={pt.title}
                                        className="w-full text-left px-2 py-1 rounded-[6px] text-[10.5px] font-medium bg-slate-100/90 hover:bg-blue-50 text-slate-600 hover:text-[#002e6d] dark:bg-slate-700/60 dark:hover:bg-slate-700 dark:text-slate-200 truncate transition-colors cursor-pointer"
                                      >
                                        {pt.title}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </FreeformHomeWidget>
        );

      case 'guide':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.guide}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
          >
            <div className="grid gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[780px]">
                {isEn
                  ? 'Explore the 3-Tier management flow (Projects/Campaigns → Tasks → Handover Checklists) of Phuc Sinh Consumers.'
                  : 'Khám phá luồng quản trị 3-Tier (Dự án/Chiến dịch → Công việc → Checklist bàn giao) của Phuc Sinh Consumers.'}
              </p>
              <div className="grid grid-flow-col auto-cols-max items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('/workflow')}
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-bold bg-[#002e6d] hover:bg-[#001f4d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white transition-colors cursor-pointer"
                >
                  <FolderKanban size={13} />
                  <span>{isEn ? 'Open Workflow' : 'Mở Quản lý tiến độ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Megaphone size={13} />
                  <span>{isEn ? 'Projects & Campaigns' : 'Dự án / Chiến dịch'}</span>
                </button>
              </div>
            </div>
          </FreeformHomeWidget>
        );

      case 'staff_spotlight':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.staff_spotlight}
            icon={<User size={14} />}
            accentTone="navy"
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerRight={<StaffSpotlightScopePicker model={perfModel} />}
          >
            <StaffSpotlightWidget model={perfModel} />
          </FreeformHomeWidget>
        );

      case 'performance_charts':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.performance_charts}
            icon={<BarChart2 size={14} />}
            accentTone="navy"
            countBadge={`${perfModel.pct}%`}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
          >
            <CompletionAllocationWidget model={perfModel} />
          </FreeformHomeWidget>
        );

      case 'activity_history':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.activity_history}
            icon={<Activity size={14} />}
            accentTone="navy"
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
            headerRight={
              <ActivityDensityPill
                density={activityDensity}
                onToggle={toggleActivityDensity}
                lang={lang}
              />
            }
          >
            <ActivityHistoryWidget model={perfModel} density={activityDensity} />
          </FreeformHomeWidget>
        );

      case 'upcoming_projects':
        return (
          <FreeformHomeWidget
            key={key}
            id={key}
            title={widgetLabels.upcoming_projects}
            dragLabel={dragLabel}
            rect={rect}
            canvasRef={canvasRef}
            onChangeRect={onChangeRect}
            onBringToFront={onBringToFront}
            isOverlapping={overlappingWidgetKeys.has(key)}
            resizeLabel={resizeLabel}
          >
            <UpcomingProjectsWidget
              model={perfModel}
              onOpenParent={(parent) => {
                setSelectedTask(null);
                setParentDrawer(parent);
              }}
              onOpenTask={(taskId) => {
                const found = tasks.find((tk) => String(tk.id) === taskId);
                if (found) openTaskInDrawer(found);
              }}
            />
          </FreeformHomeWidget>
        );
    }
  };

  return (
    <div className="w-full grid grid-rows-[auto_minmax(0,1fr)] gap-3 xl:h-full xl:min-h-0 xl:overflow-visible">
      {/* Header: Profile (left) + Summary & Customize (right) */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 xl:gap-3 pb-2.5 xl:pb-3 border-b border-slate-200/70 dark:border-slate-800/80 relative z-40">
        <div className="min-w-0">
          <ProfileHeader role={profile?.role || 'member'} bare />
        </div>

        <div className="grid grid-flow-col auto-cols-max items-center gap-2.5 relative justify-self-end max-w-full">
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'This week · ' : 'Tuần này · '}
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                ✓ {doneMineCount}
              </span>{' '}
              {isEn ? 'completed' : 'việc hoàn thành'}
            </span>

            <div ref={customizeAnchorRef} className="relative inline-block">
              <button
                type="button"
                onClick={() => setCustomizeOpen((prev) => !prev)}
                aria-label={isEn ? 'Customize widgets' : 'Tùy chỉnh widget'}
                className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-[9px] text-xs font-semibold bg-white/80 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors cursor-pointer"
              >
                <SlidersHorizontal size={13} />
                <span className="hidden sm:inline">{isEn ? 'Customize widgets' : 'Tùy chỉnh widget'}</span>
              </button>

              {customizeOpen && (
                <FilterPopover
                  anchorRef={customizeAnchorRef}
                  panelRef={customizePanelRef}
                  align="right"
                  onClose={() => setCustomizeOpen(false)}
                  className="w-[260px] p-2.5 grid gap-1.5"
                >
                  <p className="px-1.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {isEn ? 'Workspace Widgets' : 'Widget cơ bản'}
                  </p>
                  {BASIC_WIDGETS.map((key) => {
                    const checked = visibleWidgets.includes(key);
                    return (
                      <label
                        key={key}
                        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-2 py-1.5 rounded-[8px] border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWidget(key)}
                          className="rounded border-slate-300 text-[#002e6d] focus:ring-[#002e6d]"
                        />
                        <span className="truncate">{widgetLabels[key]}</span>
                      </label>
                    );
                  })}

                  {canViewDashboard && (
                    <>
                      <div className="h-px bg-slate-200/70 dark:bg-slate-800 my-1" />
                      <p className="px-1.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        {isEn ? 'Performance & Analytics' : 'Hiệu suất & Thống kê'}
                      </p>
                      {PERF_WIDGETS.map((key) => {
                        const checked = visibleWidgets.includes(key);
                        return (
                          <label
                            key={key}
                            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-2 py-1.5 rounded-[8px] border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleWidget(key)}
                              className="rounded border-slate-300 text-[#002e6d] focus:ring-[#002e6d]"
                            />
                            <span className="truncate">{widgetLabels[key]}</span>
                          </label>
                        );
                      })}
                    </>
                  )}

                  <div className="border-t border-slate-200/70 dark:border-slate-800 pt-1.5 mt-1">
                    <button
                      type="button"
                      onClick={resetLayout}
                      className="w-full inline-grid grid-flow-col auto-cols-max items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border border-transparent text-xs font-semibold text-slate-600 hover:text-[#002e6d] hover:bg-blue-100/65 hover:border-blue-300/75 dark:text-slate-300 dark:hover:text-white dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} />
                      <span>{isEn ? 'Reset layout' : 'Đặt lại bố cục'}</span>
                    </button>
                  </div>
                </FilterPopover>
              )}
            </div>
          </div>
      </div>

      {/* Freeform Canvas (xl:) + Responsive Grid (< 1280px) */}
      <div ref={canvasRef} className="home-freeform-canvas overflow-visible">
        {orderedVisibleWidgets.map(renderWidget)}
      </div>

      {/* Persistent Right Detail Drawer — synced with TaskList / WorkflowManagement */}
      {typeof document !== 'undefined' && createPortal(
      <div
        ref={detailDrawerRef}
        inert={!detailDrawerOpen}
        aria-hidden={!detailDrawerOpen}
        data-lg-tint={
          parentDrawer?.kind === 'campaign'
            ? 'campaign'
            : parentDrawer?.kind === 'project'
              ? 'project'
              : selectedTask?.status === 'done' || selectedTask?.status === 'completed'
                ? 'done'
                : 'task'
        }
        style={{ '--panel-width': `${drawerWidth}px` } as React.CSSProperties}
        className={`dashboard-detail-drawer bg-white dark:bg-[#0a192f] shrink-0 ${
          detailDrawerOpen
            ? 'w-full max-w-full xl:max-w-[min(var(--panel-width),50vw)] xl:w-[var(--panel-width)] opacity-100 pointer-events-auto border ' +
              (parentDrawer?.kind === 'campaign'
                ? 'shadow-drawer-campaign border-amber-500/20'
                : parentDrawer?.kind === 'project'
                  ? 'shadow-drawer-project border-violet-500/20'
                  : 'shadow-drawer-task border-blue-500/20')
            : 'w-0 min-w-0 shadow-none border-0 opacity-0 pointer-events-none'
        } z-[95] xl:z-[85] ${!drawerResizing ? 'transition-[width,opacity] duration-200 ease-out' : ''}`}
      >
        {detailDrawerOpen && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              setDrawerResizing(true);
            }}
            title={isEn ? 'Drag to resize panel' : 'Kéo để thay đổi độ rộng bảng'}
            className="hidden xl:grid place-items-center absolute left-0 inset-y-0 w-3.5 cursor-col-resize z-30 group/resize select-none"
          >
            <div
              className={`w-1 rounded-full transition-all duration-200 ${
                drawerResizing
                  ? 'bg-blue-500 h-16 w-1.5 shadow-xs'
                  : 'h-12 bg-slate-300/80 dark:bg-slate-600/80 group-hover/resize:bg-blue-500 group-hover/resize:h-16 group-hover/resize:w-1.5 shadow-xs'
              }`}
            />
          </div>
        )}

        {parentDrawer ? (
          <ProjectCampaignDetailPanel
            embedded
            item={{
              id: parentDrawer.id,
              name:
                parentDrawer.name ||
                (parentDrawer.kind === 'campaign' ? t('projects.campaigns') : t('projects.projects')),
            }}
            kind={parentDrawer.kind}
            onClose={closeDetailDrawer}
            onOpenSubtask={(subtask, subKind) => {
              const rawId = String(subtask.id).replace(/^(ps|cs)-/, '');
              const prefixedId = taskKey(subKind, rawId);
              const matched = tasks.find(
                (item) => String(item.id) === prefixedId || String(item.id) === rawId
              );
              openTaskInDrawer(
                matched || {
                  ...subtask,
                  id: prefixedId,
                  ...(subKind === 'project_subtask'
                    ? { project_id: parentDrawer.id, project: { id: parentDrawer.id, name: parentDrawer.name } }
                    : { campaign_id: parentDrawer.id, campaign: { id: parentDrawer.id, name: parentDrawer.name } }),
                }
              );
            }}
            onOpenTask={(task) => {
              const taskId = String(task.id);
              const matched = tasks.find((item) => String(item.id) === taskId);
              openTaskInDrawer(
                matched || {
                  ...task,
                  id: taskId,
                  ...(parentDrawer.kind === 'project'
                    ? { project_id: parentDrawer.id, project: task.project || { id: parentDrawer.id, name: parentDrawer.name } }
                    : { campaign_id: parentDrawer.id, campaign: task.campaign || { id: parentDrawer.id, name: parentDrawer.name } }),
                }
              );
            }}
            onUpdated={refreshHomeData}
          />
        ) : selectedTask ? (
          String(selectedTask.id).startsWith('ps-') || String(selectedTask.id).startsWith('cs-') ? (
            <SubtaskDetailPanel
              embedded
              subtask={{ ...selectedTask, id: String(selectedTask.id).slice(3) }}
              entityType={
                String(selectedTask.id).startsWith('ps-') ? 'project_subtask' : 'campaign_subtask'
              }
              parentName={selectedTask.project?.name || selectedTask.campaign?.name}
              profile={profile}
              people={workspace.users as any}
              onClose={closeDetailDrawer}
              onOpenParent={({ kind, id, name }) => {
                setSelectedTask(null);
                setParentDrawer({ kind, id, name });
              }}
              onUpdated={(updated) => {
                if (updated) {
                  setSelectedTask((current: any) => ({ ...current, ...updated, id: current.id }));
                }
                refreshHomeData();
              }}
            />
          ) : (
            <TaskDetailPanel
              embedded
              task={selectedTask}
              isOpen
              onClose={closeDetailDrawer}
              onOpenParent={({ kind, id, name }) => {
                setSelectedTask(null);
                setParentDrawer({ kind, id, name });
              }}
              onTaskUpdated={(updated) => {
                if (updated) setSelectedTask((current: any) => ({ ...current, ...updated }));
                refreshHomeData();
              }}
            />
          )
        ) : null}
      </div>,
      document.body
      )}
      {(() => {
        if (!overviewQuickEdit) return null;
        const { task, field } = overviewQuickEdit;
        const closePopover = () => setOverviewQuickEdit(null);
        if (field === 'status') {
          return (
            <InlineStatusPopover
              key={`${task.id}-${field}`}
              anchorRef={overviewAnchorRef}
              value={task.status || 'todo'}
              options={[
                { value: 'todo', label: isEn ? 'To Do' : 'Cần làm' },
                { value: 'in_progress', label: isEn ? 'In Progress' : 'Đang làm' },
                { value: 'review', label: isEn ? 'Pending Approval' : 'Chờ duyệt' },
                { value: 'done', label: isEn ? 'Completed' : 'Hoàn thành' },
              ]}
              onSelect={(nextStatus) => applyOverviewTaskPatch(task, { status: nextStatus }, isEn ? 'Status updated' : 'Đã cập nhật trạng thái')}
              onClose={closePopover}
            />
          );
        }

        if (field === 'due') {
          return (
            <InlineDatePopover
              key={`${task.id}-${field}`}
              anchorRef={overviewAnchorRef}
              startDate={task.due_date}
              endDate={task.due_date}
              mode="single"
              align="right"
              onSave={(_s, nextEnd) => applyOverviewTaskPatch(task, { due_date: nextEnd || null }, isEn ? 'Due date updated' : 'Đã cập nhật hạn chót')}
              onClose={closePopover}
            />
          );
        }
        if (field === 'assignee') {
          const assignable = workAssignmentPeople(profile, workspace.users, (task as any).department_id);
          const picOnlyIds = task.assignee_id ? [String(task.assignee_id)] : [];
          const customAssigneeIds = (((task as any)?.custom_fields?.assignee_ids as (string | number)[]) || []).map(String);
          const parentPics = (task.parent_pic_ids || []).map(String);
          const subOnlyIds = Array.from(
            new Set([...customAssigneeIds, ...parentPics].filter((id) => id && !picOnlyIds.includes(id)))
          );
          return (
            <InlinePeoplePopover
              key={`${task.id}-${field}`}
              anchorRef={overviewAnchorRef}
              title={isEn ? 'Assignee' : 'Người thực hiện'}
              multiple
              showPrimarySubRoles
              entityKind={(task as any).campaign_id ? 'campaign' : 'project'}
              align="right"
              people={assignable.map((person) => ({
                id: person.id,
                name: person.name,
                avatar_url: person.avatar_url,
                departmentName: person.department?.name,
              }))}
              selectedIds={picOnlyIds}
              subSelectedIds={subOnlyIds}
              onSave={() => {}}
              onSaveRoles={(picIds, subIds) => {
                const primaryId = picIds[0] ? Number(picIds[0]) : null;
                const combinedSubs = Array.from(
                  new Set([...picIds.slice(1), ...subIds].map(Number).filter((n) => Number.isFinite(n) && n !== primaryId))
                );
                const nextCustomFields = {
                  ...((task as any)?.custom_fields || {}),
                  assignee_ids: primaryId != null ? [primaryId, ...combinedSubs] : combinedSubs,
                };
                return applyOverviewTaskPatch(
                  task,
                  { assignee_id: primaryId, custom_fields: nextCustomFields },
                  isEn ? 'PIC & Sub-PIC updated' : 'Đã cập nhật PIC & Sub-PIC'
                );
              }}
              onClose={closePopover}
            />
          );
        }
        return null;
      })()}
    </div>
  );
};
