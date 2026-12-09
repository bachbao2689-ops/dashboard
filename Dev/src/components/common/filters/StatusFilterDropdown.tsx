import {FilterPopover} from './FilterPopover';
import {ActionButton} from '../ActionButton';
import React, { useRef, useEffect } from 'react';
import { CheckCircle2, ChevronDown } from '../icons';
import { useTranslation } from '../../../i18n/translations';

export interface StatusFilterOption {
  key: string;
  label: string;
  dot: string;
}

interface StatusFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: StatusFilterOption[];
  label?: string;
  icon?: React.ReactNode;
  allKey?: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  compact?: boolean;
}

function statusPillTone(key: string): { pill: string; dot: string } {
  switch (key) {
    case 'open':
      return { pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25', dot: 'bg-blue-500' };
    case 'planning':
      return { pill: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/25', dot: 'bg-purple-500' };
    case 'in_progress':
    case 'in-progress':
    case 'active':
      return { pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25', dot: 'bg-sky-500' };
    case 'pending_approval':
    case 'pending-approval':
      return { pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25', dot: 'bg-amber-500' };
    case 'completed':
    case 'done':
      return { pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25', dot: 'bg-emerald-500' };
    case 'on_hold':
    case 'on-hold':
      return { pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25', dot: 'bg-rose-500' };
    default:
      return { pill: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/25', dot: 'bg-slate-400' };
  }
}

export const StatusFilterDropdown: React.FC<StatusFilterDropdownProps> = ({
  value,
  onChange,
  options,
  label,
  icon,
  allKey = 'all',
  isOpen,
  onToggle,
  onClose,
  align = 'left',
  compact = false,
}) => {
  const { t } = useTranslation();
  const defaultLabel = label || t('projects.filterStatus');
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

  const selectedOption = options.find(o => o.key === value);
  const isFiltered = allKey !== undefined ? value !== allKey : (value !== 'all' && value !== '');
  const displayLabel = isFiltered && selectedOption ? selectedOption.label : defaultLabel;

  return (
    <div ref={containerRef} className="mobile-filter-control relative inline-block text-left">
      <ActionButton
        icon={icon || <CheckCircle2 size={14} className={isFiltered || isOpen ? 'text-current' : 'text-current opacity-75'} />}
        type="button"
        aria-expanded={isOpen}
        data-filtered={isFiltered ? 'true' : undefined}
        title={isFiltered ? `${t('projects.filterStatus')}: ${displayLabel}` : defaultLabel}
        aria-label={isFiltered ? `${t('projects.filterStatus')}: ${displayLabel}` : defaultLabel}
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
              {isFiltered ? displayLabel : t('common.status')}
            </span>
            <ChevronDown size={11} className={`text-current opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        ) : (
          <>
            <span className="max-w-[120px] truncate">{displayLabel}</span>
            <ChevronDown size={12} className={`text-current opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        )}
      </ActionButton>

      {isOpen && (
        <FilterPopover onClose={onClose} anchorRef={containerRef} panelRef={panelRef} align={align}
          className="w-52 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-[10px] shadow-xl z-50 p-1.5 animate-in fade-in zoom-in-95 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] grid grid-cols-1 gap-0.5"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-2 py-1 text-[10.5px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">
            {defaultLabel}
          </div>
          {options.map(opt => {
            const active = value === opt.key;
            const tone = statusPillTone(opt.key);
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
                <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-fit max-w-full justify-self-start whitespace-nowrap ${tone.pill}`}>
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`} />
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
