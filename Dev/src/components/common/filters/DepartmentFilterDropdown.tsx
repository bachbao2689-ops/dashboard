import {FilterPopover} from './FilterPopover';
import {ActionButton} from '../ActionButton';
import React, { useRef, useEffect, useState, useMemo } from 'react';
import { Building2, ChevronDown, CheckCircle2, Search, X } from '../icons';
import { useTranslation } from '../../../i18n/translations';

interface DepartmentFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
  departments: { id: string | number; name: string }[];
  label?: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  disabled?: boolean;
  compact?: boolean;
}

export const DepartmentFilterDropdown: React.FC<DepartmentFilterDropdownProps> = ({
  value,
  onChange,
  departments,
  label,
  isOpen,
  onToggle,
  onClose,
  align = 'left',
  disabled = false,
  compact = false,
}) => {
  const { t, lang } = useTranslation();
  const defaultLabel = label || t('common.allDepartments');
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setSearchOpen(false);
      setSearchQuery('');
      return;
    }
    const handleDocumentClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node) && !panelRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, [isOpen, onClose]);

  const selectedDept = departments.find(d => String(d.id) === String(value));
  const displayLabel = value && selectedDept ? selectedDept.name : defaultLabel;
  const isFiltered = Boolean(value);

  const filteredDepartments = useMemo(() => {
    if (!searchQuery.trim()) return departments;
    const q = searchQuery.trim().toLowerCase();
    return departments.filter(d => (d.name || '').toLowerCase().includes(q));
  }, [departments, searchQuery]);

  return (
    <div ref={containerRef} className="mobile-filter-control relative inline-block text-left">
      <ActionButton
        icon={<Building2 size={14} className={isFiltered ? 'text-primary dark:text-blue-400' : 'text-gray-400'} />}
        type="button"
        aria-expanded={isOpen}
        disabled={disabled}
        data-filtered={isFiltered ? 'true' : undefined}
        title={
          disabled
            ? (selectedDept ? `Cố định: ${selectedDept.name}` : 'Cố định theo phòng ban')
            : isFiltered
            ? `${t('common.department')}: ${displayLabel}`
            : defaultLabel
        }
        aria-label={
          disabled
            ? (selectedDept ? `Cố định: ${selectedDept.name}` : 'Cố định theo phòng ban')
            : isFiltered
            ? `${t('common.department')}: ${displayLabel}`
            : defaultLabel
        }
        onClick={e => {
          if (disabled) return;
          e.stopPropagation();
          onToggle();
        }}
        className={
          compact
            ? `filter-dropdown-trigger h-7 px-2.5 rounded-[7px] border text-[11px] font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 whitespace-nowrap transition-all ${
                disabled
                  ? 'border-sky-500/50 bg-sky-50/50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 opacity-90 cursor-default font-semibold'
                  : isFiltered
                  ? 'border-primary/40 bg-primary/10 text-primary dark:bg-primary/20 dark:border-primary/50 dark:text-blue-400 font-semibold cursor-pointer'
                  : 'border-gray-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-700/60 cursor-pointer'
              }`
            : `filter-dropdown-trigger h-9 px-3 rounded-[8px] border text-xs font-medium inline-grid grid-flow-col auto-cols-max items-center gap-1.5 transition-all shadow-2xs ${
                disabled
                  ? 'border-sky-500/50 bg-sky-50/50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 opacity-90 cursor-default font-semibold'
                  : isFiltered
                  ? 'border-primary/40 bg-primary/10 text-primary dark:bg-primary/20 dark:border-primary/50 dark:text-blue-400 font-semibold cursor-pointer'
                  : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700/60 cursor-pointer'
              }`
        }
      >
        {compact ? (
          <>
            <span className="max-w-[96px] truncate">
              {isFiltered || disabled ? displayLabel : t('common.department')}
            </span>
            {!disabled && <ChevronDown size={11} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
          </>
        ) : (
          <>
            <span className="max-w-[120px] truncate">{displayLabel}</span>
            {!disabled && <ChevronDown size={12} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
          </>
        )}
      </ActionButton>

      {isOpen && (
        <FilterPopover onClose={onClose} anchorRef={containerRef} panelRef={panelRef} align={align}
          className="w-56 rounded-[12px] p-2 animate-in fade-in zoom-in-95 duration-200 grid grid-rows-[auto_1fr] max-h-80"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-1.5 pb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[30px]">
            {searchOpen ? (
              <>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={lang === 'en' ? 'Search department...' : 'Tìm phòng ban...'}
                  className="w-full min-w-0 text-xs px-2.5 py-1 rounded-[6px] bg-white/75 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/80 text-gray-900 dark:text-white outline-none focus:border-blue-500"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label={lang === 'en' ? 'Close search' : 'Đóng tìm kiếm'}
                  className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
                >
                  <X size={12} />
                </button>
              </>
            ) : (
              <>
                <span className="text-[11px] font-bold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate">
                  {t('common.department')}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label={lang === 'en' ? 'Search department...' : 'Tìm phòng ban...'}
                  title={lang === 'en' ? 'Search department...' : 'Tìm phòng ban...'}
                  className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
                >
                  <Search size={13} />
                </button>
              </>
            )}
          </div>

          <div className="overflow-y-auto custom-scrollbar grid grid-cols-1 divide-y divide-blue-100/80 dark:divide-sky-500/15 max-h-56">
            <button
              type="button"
              onClick={() => {
                onChange('');
                onClose();
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-w-0 hover:bg-slate-900/5 dark:hover:bg-slate-800/70 transition-colors cursor-pointer ${
                !value
                  ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                  : 'text-gray-700 dark:text-gray-300'
              }`}
            >
              <span className="block min-w-0 truncate">{defaultLabel}</span>
              {!value && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
            </button>
            {filteredDepartments.map(d => {
              const active = String(d.id) === String(value);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    onChange(String(d.id));
                    onClose();
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-w-0 hover:bg-slate-900/5 dark:hover:bg-slate-800/70 transition-colors cursor-pointer ${
                    active
                      ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                      : 'text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <span className="block min-w-0 truncate" title={d.name}>{d.name}</span>
                  {active && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
                </button>
              );
            })}
            {filteredDepartments.length === 0 && (
              <div className="py-3 text-center text-xs text-gray-400">
                {lang === 'en' ? 'No departments found' : 'Không tìm thấy phòng ban'}
              </div>
            )}
          </div>
        </FilterPopover>
      )}
    </div>
  );
};
