import {FilterPopover} from './FilterPopover';
import {ActionButton} from '../ActionButton';
import React, { useRef, useEffect } from 'react';
import { ArrowUpDown, ChevronDown, CheckCircle2 } from '../icons';
import { useTranslation } from '../../../i18n/translations';

interface PriorityFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  compact?: boolean;
}

export const PriorityFilterDropdown: React.FC<PriorityFilterDropdownProps> = ({
  value,
  onChange,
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

  const options = [
    { key: 'all', label: t('projects.allPriorities'), dot: 'bg-slate-400', pill: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/25' },
    { key: 'urgent', label: t('projects.priorityUrgent'), dot: 'bg-red-500', pill: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25' },
    { key: 'high', label: t('projects.priorityHigh'), dot: 'bg-rose-500', pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25' },
    { key: 'medium', label: t('projects.priorityMedium'), dot: 'bg-amber-500', pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25' },
    { key: 'low', label: t('projects.priorityLow'), dot: 'bg-blue-500', pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25' }
  ];

  const selectedOption = options.find(o => o.key === value);
  const displayLabel = value !== 'all' && selectedOption ? selectedOption.label : t('projects.filterPriority');
  const isFiltered = value !== 'all';

  return (
    <div ref={containerRef} className="mobile-filter-control relative inline-block text-left">
      <ActionButton
        icon={<ArrowUpDown size={14} className={isFiltered ? 'text-primary dark:text-blue-400' : 'text-gray-400'} />}
        type="button"
        aria-expanded={isOpen}
        data-filtered={isFiltered ? 'true' : undefined}
        title={isFiltered ? `${t('projects.filterPriority')}: ${displayLabel}` : t('projects.filterPriority')}
        aria-label={isFiltered ? `${t('projects.filterPriority')}: ${displayLabel}` : t('projects.filterPriority')}
        onClick={e => {
          e.stopPropagation();
          onToggle();
        }}
        className={
          compact
            ? `filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                isFiltered
                  ? 'border-primary/40 bg-primary/10 text-primary dark:bg-primary/20 dark:border-primary/50 dark:text-blue-400 font-semibold'
                  : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60'
              }`
            : `filter-dropdown-trigger h-9 px-3 rounded-[8px] border text-xs font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-all shadow-2xs cursor-pointer ${
                isFiltered
                  ? 'border-primary/40 bg-primary/10 text-primary dark:bg-primary/20 dark:border-primary/50 dark:text-blue-400 font-semibold'
                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700/60'
              }`
        }
      >
        {compact ? (
          <>
            <span className="max-w-[96px] truncate">
              {isFiltered ? displayLabel : t('common.priority')}
            </span>
            <ChevronDown size={11} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        ) : (
          <>
            <span className="max-w-[110px] truncate">{displayLabel}</span>
            <ChevronDown size={12} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        )}
      </ActionButton>

      {isOpen && (
        <FilterPopover onClose={onClose} anchorRef={containerRef} panelRef={panelRef} align={align}
          className="w-48 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-[10px] shadow-xl z-50 p-1.5 animate-in fade-in zoom-in-95 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] grid grid-cols-1 gap-0.5"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-2 py-1 text-[10.5px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">
            {t('projects.filterPriority')}
          </div>
          {options.map(opt => {
            const active = value === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  onChange(opt.key);
                  onClose();
                }}
                className={`w-full text-left px-2 py-1.5 rounded-[7px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 hover:bg-slate-100/80 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                  active ? 'bg-primary/5 dark:bg-primary/15' : ''
                }`}
              >
                <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-fit max-w-full justify-self-start whitespace-nowrap ${opt.pill}`}>
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opt.dot}`} />
                  <span>{opt.label}</span>
                </span>
                {active && <CheckCircle2 size={13} className="text-primary dark:text-blue-400 shrink-0" />}
              </button>
            );
          })}
        </FilterPopover>
      )}
    </div>
  );
};
