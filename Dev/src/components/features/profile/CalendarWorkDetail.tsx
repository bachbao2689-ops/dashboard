import { BodyPortal } from '../../common/BodyPortal';
import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, CalendarDays, ChevronRight, FileText, FolderKanban, Megaphone, X } from '../../common/icons';
import type { CalendarItem } from '../../../lib/profileCalendar';
import { calendarKindLabel, formatCalendarDay, isCalendarDone } from '../../../lib/profileCalendar';
import { useTranslation } from '../../../i18n/translations';
import { getStatusLabel, getStatusBadgeVisual } from '../../../utils/statusTheme';
import { TaskDescriptionViewer } from '../tasks/TaskDescriptionViewer';
import { useTaskDetailVisibility } from '../../../hooks/useTaskDetailVisibility';
import { useSmartDrawerOutsideClose } from '../../../hooks/useSmartDrawerOutsideClose';

// The same drawer shape, information card and scroll/footer layout as TaskDetailPanel.
export function CalendarWorkDetail({ item, items, onClose, onBack, onOpen }: { item: CalendarItem; items: CalendarItem[]; onClose: () => void; onBack?: () => void; onOpen: (item: CalendarItem) => void }) {
  useTaskDetailVisibility(Boolean(item));
  const { t, lang } = useTranslation();
  const [width, setWidth] = useState(440);
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  useSmartDrawerOutsideClose({
    isOpen: Boolean(item),
    disabled: resizing,
    drawerRef: panelRef,
    onClose,
  });
  useEffect(() => {
    if (!resizing) return;
    const move = (e: MouseEvent) => setWidth(Math.max(300, Math.min(window.innerWidth - e.clientX, 800)));
    const up = () => setResizing(false);
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    return () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
  }, [resizing]);
  const children = items.filter(child => child.key !== item.key && (item.kind === 'project' ? child.parentId === item.id : child.campaignId === item.id));
  const Icon = item.kind === 'campaign' ? Megaphone : FolderKanban;
  const shadowClass = item.kind === 'campaign' || item.kind === 'campaign_subtask' ? 'shadow-drawer-campaign border-amber-500/20' : item.kind === 'project' || item.kind === 'project_subtask' ? 'shadow-drawer-project border-violet-500/20' : 'shadow-drawer-task border-blue-500/20';
  return (
    <BodyPortal><>
      <div 
        data-drawer-backdrop="true"
        className="fixed inset-0 bg-slate-900/30 dark:bg-slate-900/60 z-[65] xl:hidden backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside 
        ref={panelRef}
        aria-label={`Chi tiết ${calendarKindLabel[item.kind]}`} 
        style={{ '--panel-width': `${width}px` } as React.CSSProperties} 
        className={`dashboard-detail-drawer opacity-100 bg-white dark:bg-slate-800 shrink-0 w-full max-w-full xl:max-w-[calc(100vw-32px)] xl:w-[var(--panel-width)] xl:max-w-[min(var(--panel-width),50vw)] ${shadowClass} z-[70] drawer-slide-in ${!resizing ? 'transition-[width] duration-300' : ''}`}
      >
        <div onMouseDown={() => setResizing(true)} className="hidden xl:block absolute left-0 inset-y-0 w-2 -translate-x-1/2 cursor-col-resize z-10" />
        <header className="grid grid-cols-[minmax(0,1fr)_auto] shrink-0 items-center gap-3 border-b border-gray-200 px-6 py-4 dark:border-slate-700">
          <div className="grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] -ml-2 rounded-[8px] grid place-items-center cursor-pointer transition-colors hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                title={lang === 'en' ? 'Back' : 'Quay lại'}
                aria-label={lang === 'en' ? 'Back' : 'Quay lại'}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-2 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full border ${item.kind === 'campaign' || item.kind === 'campaign_subtask' ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' : item.kind === 'project' || item.kind === 'project_subtask' ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800' : 'bg-blue-50 text-primary border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'}`}>
              <Icon size={15} />
              <span>{calendarKindLabel[item.kind]}</span>
            </span>
          </div>
          <button
            type="button"
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] grid place-items-center rounded-[8px] p-2 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto custom-scrollbar p-6">
          <div>
            <h2 className="text-2xl font-bold leading-tight text-gray-900 dark:text-white">{item.title}</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {(() => {
                const effStatus = item.record?.workflow_status || item.status;
                const sLabel = getStatusLabel(effStatus, lang);
                const sVisual = getStatusBadgeVisual(effStatus);
                return (
                  <span className={`rounded-md px-2.5 py-1 text-xs font-semibold border inline-grid grid-flow-col auto-cols-max items-center gap-1.5 ${sVisual.badgeClass}`}>
                    <span>{sLabel}</span>
                  </span>
                );
              })()}
              {item.priority && <span className="rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">{item.priority}</span>}
            </div>
          </div>
          <section className="grid grid-cols-2 gap-4 rounded-2xl border border-blue-100 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-900/50"><div><p className="text-[10px] uppercase text-gray-400">{item.kind === 'campaign' ? t('projects.primaryOwner') : t('common.assignee')}</p><p className="mt-1 font-semibold">{item.owner || t('profile.notUpdated')}</p></div><div><p className="text-[10px] uppercase text-gray-400 mb-1"><CalendarDays size={12} className="mr-1 inline" />{t('common.timeline')}</p><div className="mt-1 flex items-center gap-1.5 flex-wrap text-sm"><span className="font-normal text-gray-700 dark:text-gray-300">{formatCalendarDay(item.start)}</span><span className="text-gray-400">–</span><span className="font-bold text-red-600 dark:text-red-400">{formatCalendarDay(item.due)}</span></div></div>{item.kind === 'campaign' && item.record.budget != null && <div className="col-span-2"><p className="text-[10px] uppercase text-gray-400">{t('projects.totalBudget')}</p><p className="mt-1 font-bold">{Number(item.record.budget).toLocaleString('vi-VN')}</p></div>}</section>
          <section><h3 className="mb-2 text-sm font-bold">{item.kind === 'campaign' ? t('projects.objectives') : t('common.description')}</h3><TaskDescriptionViewer description={item.description} /></section>
          <section><h3 className="mb-3 text-sm font-bold">{t('profile.myWork')} <span className="font-normal text-gray-400">({children.length})</span></h3><div className="space-y-2">{children.map(child => <button type="button" key={child.key} onClick={() => onOpen(child)} className="flex w-full items-center gap-2 rounded-xl border border-gray-100 bg-slate-50 p-3 text-left hover:bg-primary/5 dark:border-slate-700 dark:bg-slate-900/40"><FileText size={15} className="shrink-0 text-primary" /><span className="min-w-0 flex-1"><b className={`block truncate text-sm ${isCalendarDone(child.status) ? 'text-gray-400 line-through' : ''}`}>{child.title}</b><span className="mt-1 block text-xs text-gray-500">{calendarKindLabel[child.kind]} · <span className="font-bold text-red-600 dark:text-red-400">{formatCalendarDay(child.due)}</span></span></span><ChevronRight size={15} /></button>)}{children.length === 0 && <p className="py-4 text-center text-sm text-gray-400">{t('profile.noTasksInKind')}</p>}</div></section>
        </div>
        <footer className="shrink-0 border-t border-gray-200 bg-white p-4 md:p-5 dark:border-slate-700 dark:bg-slate-800" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}><button type="button" onClick={onClose} className="min-h-11 w-full rounded-xl border border-gray-200 text-sm font-semibold text-primary dark:border-slate-700 dark:text-blue-300 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors">{t('profile.backToCalendar')}</button></footer>
      </aside>
    </></BodyPortal>
  );
}
