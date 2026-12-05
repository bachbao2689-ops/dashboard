import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast, { resolveValue, useToaster, type Toast, type ToastOptions } from 'react-hot-toast';
import { AlertCircle, AlertTriangle, Check, Info, Loader2, X } from './icons';
import { useTranslation } from '../../i18n/translations';
import { localizeToastMessage } from '../../utils/localizeToastMessage';
import '../../styles/notification-popup.css';

type ToastVisualStatus = 'success' | 'error' | 'warning' | 'info' | 'loading';

function resolveToastStatus(t: Toast): ToastVisualStatus {
  if (t.type === 'success') return 'success';
  if (t.type === 'error') return 'error';
  if (t.type === 'loading') return 'loading';
  const ariaStatus = (t.ariaProps as Record<string, string> | undefined)?.['data-toast-status'];
  if (ariaStatus === 'warning' || t.id.startsWith('warn:')) return 'warning';
  if (ariaStatus === 'info' || t.id.startsWith('info:')) return 'info';
  return 'info';
}

export const notifyToast = {
  success: (message: Parameters<typeof toast.success>[0], options?: ToastOptions) =>
    toast.success(message, options),
  error: (message: Parameters<typeof toast.error>[0], options?: ToastOptions) =>
    toast.error(message, options),
  loading: (message: Parameters<typeof toast.loading>[0], options?: ToastOptions) =>
    toast.loading(message, options),
  warning: (message: Parameters<typeof toast>[0], options?: ToastOptions) =>
    toast(message, {
      ...options,
      id: options?.id ?? `warn:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    }),
  info: (message: Parameters<typeof toast>[0], options?: ToastOptions) =>
    toast(message, {
      ...options,
      id: options?.id ?? `info:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    }),
  action: (message: Parameters<typeof toast>[0], options?: ToastOptions) =>
    toast(message, {
      ...options,
      id: options?.id ?? `info:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    }),
};

const STACK_GAP = 8;
const MAX_VISIBLE_TOASTS = 4;

export const DashboardToastHost: React.FC = () => {
  const { lang } = useTranslation();
  const { toasts, handlers } = useToaster({
    duration: 3000,
    success: { duration: 3000 },
    error: { duration: 3000 },
  });
  const { startPause, endPause } = handlers;
  const [hovered, setHovered] = useState(false);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const activeToasts = useMemo(
    () => toasts.slice(0, MAX_VISIBLE_TOASTS),
    [toasts],
  );

  const visibleCount = useMemo(
    () => activeToasts.filter((t) => t.visible).length,
    [activeToasts],
  );

  useEffect(() => {
    if (visibleCount === 0 && hovered) {
      setHovered(false);
    }
  }, [visibleCount, hovered]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      setHeights((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const id = el.dataset.toastId;
          if (!id) continue;
          const h = Math.ceil(el.getBoundingClientRect().height);
          if (h > 0 && next[id] !== h) {
            next[id] = h;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    itemRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activeToasts]);

  const { offsets, containerHeight } = useMemo(() => {
    if (!hovered) {
      const topHeight = activeToasts[0] ? heights[activeToasts[0].id] ?? 38 : 0;
      const peek = activeToasts.length >= 3 ? 19 : activeToasts.length === 2 ? 10 : 0;
      return {
        offsets: activeToasts.map((_, idx) => {
          if (idx === 0) return { y: 0, scale: 1, z: 40 };
          if (idx === 1) return { y: 10, scale: 0.95, z: 30 };
          if (idx === 2) return { y: 19, scale: 0.9, z: 20 };
          return { y: 26, scale: 0.86, z: 10 };
        }),
        containerHeight: activeToasts.length > 0 ? topHeight + peek : 0,
      };
    }

    let accY = 0;
    const computed = activeToasts.map((t, idx) => {
      const y = accY;
      const h = heights[t.id] ?? 38;
      accY += h + STACK_GAP;
      return { y, scale: 1, z: 40 - idx };
    });

    return {
      offsets: computed,
      containerHeight: activeToasts.length > 0 ? Math.max(0, accY - STACK_GAP) : 0,
    };
  }, [activeToasts, heights, hovered]);

  if (activeToasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label={lang === 'en' ? 'Notifications' : 'Thông báo'}
      className="dashboard-toast-host fixed top-[calc(20px+env(safe-area-inset-top,0px))] right-[calc(16px+env(safe-area-inset-right,0px))] z-[10000] pointer-events-none"
    >
      <div
        onMouseEnter={() => {
          setHovered(true);
          startPause();
        }}
        onMouseLeave={() => {
          setHovered(false);
          endPause();
        }}
        style={{ '--toast-stack-h': `${containerHeight}px` } as React.CSSProperties}
        className="relative grid w-full h-[var(--toast-stack-h,0px)] pointer-events-none transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        {activeToasts.map((t, idx) => {
          const status = resolveToastStatus(t);
          const metric = offsets[idx] ?? { y: 0, scale: 1, z: 10 };

          const iconConfig =
            status === 'success'
              ? { bg: 'bg-emerald-500', icon: <Check size={13} strokeWidth={2.5} /> }
              : status === 'error'
                ? { bg: 'bg-rose-500', icon: <AlertCircle size={13} strokeWidth={2.3} /> }
                : status === 'warning'
                  ? { bg: 'bg-amber-500', icon: <AlertTriangle size={13} strokeWidth={2.3} /> }
                  : status === 'loading'
                    ? { bg: 'bg-[#002e6d] dark:bg-sky-500', icon: <Loader2 size={13} className="animate-spin" /> }
                    : { bg: 'bg-blue-600', icon: <Info size={13} strokeWidth={2.3} /> };

          return (
            <div
              key={t.id}
              data-toast-id={t.id}
              data-visible={t.visible ? 'true' : 'false'}
              ref={(node) => {
                if (node) {
                  itemRefs.current.set(t.id, node);
                  const h = Math.ceil(node.getBoundingClientRect().height);
                  if (h > 0 && heights[t.id] !== h) {
                    setHeights((prev) => (prev[t.id] === h ? prev : { ...prev, [t.id]: h }));
                  }
                } else {
                  itemRefs.current.delete(t.id);
                }
              }}
              style={
                {
                  '--toast-y': `${metric.y}px`,
                  '--toast-scale': String(metric.scale),
                  '--toast-z': String(metric.z),
                } as React.CSSProperties
              }
              className="dashboard-toast-item group absolute top-0 right-0 w-fit max-w-full grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-1.5 pl-2 pr-3 rounded-[10px] popup-liquid-glass shadow-xl pointer-events-auto opacity-0 data-[visible='true']:opacity-100"
              {...t.ariaProps}
            >
              <div className={`w-6 h-6 rounded-[7px] grid place-items-center text-white shadow-xs shrink-0 ${iconConfig.bg}`}>
                {iconConfig.icon}
              </div>

              <div className="min-w-0 grid gap-0.5">
                <div className="text-[12px] font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                  {(() => {
                    const resolved = resolveValue(t.message, t);
                    return typeof resolved === 'string'
                      ? localizeToastMessage(resolved, lang === 'en' ? 'en' : 'vi')
                      : resolved;
                  })()}
                </div>
              </div>

              <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                {lang === 'en' ? 'now' : 'vừa xong'}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toast.dismiss(t.id);
                }}
                aria-label={lang === 'en' ? 'Dismiss notification' : 'Đóng thông báo'}
                className="dashboard-toast-close absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full grid place-items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white shadow-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
