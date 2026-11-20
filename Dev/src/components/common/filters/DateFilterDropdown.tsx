import { FilterPopover } from './FilterPopover';
import { CalendarRangeSurface } from './CalendarRangeSurface';
import { ActionButton } from '../ActionButton';
import React, { useEffect, useMemo, useRef } from 'react';
import { Calendar as CalendarIcon, ChevronDown } from '../icons';
import { useTranslation } from '../../../i18n/translations';

interface DateFilterDropdownProps {
  calendarFilter: string;
  customStartDate?: string;
  customEndDate?: string;
  onSelectPreset: (preset: string) => void;
  onApplyCustomRange: (start: string, end: string) => void;
  onClear: () => void;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  compact?: boolean;
}

const formatVN = (dateStr?: string | null) => {
  if (!dateStr) return '';
  const ymd = dateStr.split('T')[0];
  const parts = ymd.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

export const DateFilterDropdown: React.FC<DateFilterDropdownProps> = ({
  calendarFilter,
  customStartDate = '',
  customEndDate = '',
  onSelectPreset,
  onApplyCustomRange,
  onClear,
  isOpen,
  onToggle,
  onClose,
  align = 'left',
  compact = false,
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleDocumentClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node) && !panelRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, [isOpen, onClose]);

  const presets = useMemo(
    () => [
      { key: 'all', label: t('projects.allDates') },
      { key: 'ongoing', label: t('projects.dateOngoing') },
      { key: 'this_week', label: t('projects.dateThisWeek') },
      { key: 'this_month', label: t('projects.dateThisMonth') },
      { key: 'due_soon', label: t('projects.dateDueSoon') },
      { key: 'overdue', label: t('projects.dateOverdue') },
    ],
    [t],
  );

  const hasCustom = Boolean(customStartDate || customEndDate);
  const isFiltered = calendarFilter !== 'all' || hasCustom;

  const triggerLabel = useMemo(() => {
    if (hasCustom) {
      if (customStartDate && customEndDate) {
        return `${formatVN(customStartDate)} – ${formatVN(customEndDate)}`;
      }
      return formatVN(customStartDate || customEndDate);
    }
    const found = presets.find(p => p.key === calendarFilter);
    return found && calendarFilter !== 'all' ? found.label : t('projects.filterCalendar');
  }, [hasCustom, customStartDate, customEndDate, calendarFilter, presets, t]);

  return (
    <div ref={containerRef} className="mobile-filter-control relative inline-block text-left">
      <ActionButton
        icon={<CalendarIcon size={14} className={isFiltered ? 'text-primary dark:text-blue-400' : 'text-gray-400'} />}
        type="button"
        aria-expanded={isOpen}
        data-filtered={isFiltered ? 'true' : undefined}
        title={isFiltered ? `${t('projects.filterCalendar')}: ${triggerLabel}` : t('projects.filterCalendar')}
        aria-label={isFiltered ? `${t('projects.filterCalendar')}: ${triggerLabel}` : t('projects.filterCalendar')}
        onClick={e => {
          e.stopPropagation();
          onToggle();
        }}
        className={
          compact
            ? `filter-dropdown-trigger w-[34px] h-[34px] p-0 rounded-[8px] text-xs font-medium grid place-items-center transition-colors relative cursor-pointer ${
                isFiltered
                  ? 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-400 font-semibold'
                  : 'text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/70 dark:hover:bg-slate-800/60'
              }`
            : `filter-dropdown-trigger h-9 px-3 rounded-[8px] border text-xs font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                isFiltered
                  ? 'border-primary/40 bg-primary/10 text-primary dark:bg-primary/20 dark:border-primary/50 dark:text-blue-400 font-semibold'
                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700/60'
              }`
        }
      >
        {compact ? (
          isFiltered && (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-blue-500 dark:bg-[#4eb648] ring-1 ring-white dark:ring-slate-900 pointer-events-none" />
          )
        ) : (
          <>
            <span className="max-w-[130px] truncate">{triggerLabel}</span>
            <ChevronDown size={12} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        )}
      </ActionButton>

      {isOpen && (
        <FilterPopover
          onClose={onClose}
          anchorRef={containerRef}
          panelRef={panelRef}
          align={align}
          className="rounded-[12px] p-0 overflow-x-hidden max-w-[calc(100vw-24px)] max-h-[85vh] overflow-y-auto custom-scrollbar z-50 animate-in fade-in zoom-in-95 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          onClick={e => e.stopPropagation()}
        >
          <CalendarRangeSurface
            calendarFilter={calendarFilter}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onSelectPreset={onSelectPreset}
            onSelectCustomRange={onApplyCustomRange}
            onClear={onClear}
            onClose={onClose}
          />
        </FilterPopover>
      )}
    </div>
  );
};
