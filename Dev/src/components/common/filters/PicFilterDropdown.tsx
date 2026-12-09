import {FilterPopover} from './FilterPopover';
import {ActionButton} from '../ActionButton';
import React, { useState, useRef, useEffect } from 'react';
import { Users, ChevronDown, CheckCircle2, Search, X } from '../icons';
import { Avatar } from '../Avatar';
import { useTranslation } from '../../../i18n/translations';

export interface FilterPerson {
  id: string | number;
  name: string;
  avatar_url?: string | null;
  department_name?: string | null;
  department?: { name?: string | null } | null;
  departments?: { name: string } | null;
}

const getPersonDepartmentName = (person: FilterPerson) =>
  (person.departments?.name || person.department?.name || person.department_name || '').trim();

export interface DepartmentPeopleGroup<T extends FilterPerson = FilterPerson> {
  departmentName: string;
  isOther: boolean;
  members: T[];
}

export function groupPeopleByDepartment<T extends FilterPerson>(
  people: T[],
  otherLabel: string,
): DepartmentPeopleGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const person of people) {
    const deptName = getPersonDepartmentName(person);
    const list = groups.get(deptName);
    if (list) list.push(person);
    else groups.set(deptName, [person]);
  }

  const sortedEntries = Array.from(groups.entries()).sort(([a], [b]) => {
    if (!a && b) return 1;
    if (a && !b) return -1;
    return a.localeCompare(b, 'vi');
  });

  return sortedEntries.map(([dept, members]) => ({
    departmentName: dept || otherLabel,
    isOther: !dept,
    members: [...members].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi')),
  }));
}

interface PicFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
  people: FilterPerson[];
  currentUserId?: string | number;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  label?: string;
  allKey?: string;
  allLabel?: string;
  showUnassigned?: boolean;
  showMe?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
  compact?: boolean;
}

export const PicFilterDropdown: React.FC<PicFilterDropdownProps> = ({
  value,
  onChange,
  people,
  currentUserId,
  currentUserName = 'Me',
  currentUserAvatar,
  label,
  allKey = 'all',
  allLabel,
  showUnassigned = true,
  showMe = true,
  isOpen,
  onToggle,
  onClose,
  align = 'left',
  compact = false,
}) => {
  const { t, lang } = useTranslation();
  const defaultLabel = label || t('projects.filterPic');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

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

  const selectedPerson = people.find(p => String(p.id) === value);
  const displayLabel =
    value === allKey
      ? defaultLabel
      : showMe && value === 'me'
      ? `${t('projects.picAssignedToMe')}`
      : showUnassigned && value === 'unassigned'
      ? t('projects.picUnassigned')
      : selectedPerson?.name || defaultLabel;

  const isFiltered = value !== allKey;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredPeople = !normalizedQuery
    ? people
    : people.filter(p => {
        const deptName = getPersonDepartmentName(p).toLowerCase();
        return p.name.toLowerCase().includes(normalizedQuery) || deptName.includes(normalizedQuery);
      });
  const groupedPeople = groupPeopleByDepartment(
    filteredPeople,
    lang === 'en' ? 'Other' : 'Khác',
  );

  return (
    <div ref={containerRef} className="mobile-filter-control relative inline-block text-left">
      <ActionButton
        icon={<Users size={14} className={isFiltered ? 'text-primary dark:text-blue-400' : 'text-gray-400'} />}
        type="button"
        aria-expanded={isOpen}
        data-filtered={isFiltered ? 'true' : undefined}
        title={isFiltered ? `${t('projects.filterPic')}: ${displayLabel}` : defaultLabel}
        aria-label={isFiltered ? `${t('projects.filterPic')}: ${displayLabel}` : defaultLabel}
        onClick={e => {
          e.stopPropagation();
          onToggle();
          setSearchQuery('');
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
              {isFiltered ? displayLabel : 'PIC'}
            </span>
            <ChevronDown size={11} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        ) : (
          <>
            <span className="max-w-[120px] truncate">{displayLabel}</span>
            <ChevronDown size={12} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </>
        )}
      </ActionButton>

      {isOpen && (
        <FilterPopover onClose={onClose} anchorRef={containerRef} panelRef={panelRef} align={align}
          className="w-64 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-[10px] shadow-xl z-50 p-2 animate-in fade-in zoom-in-95 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] grid grid-rows-[auto_minmax(0,1fr)] max-h-80"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-1.5 pb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[30px]">
            {searchOpen ? (
              <>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={t('projects.searchPic')}
                  className="w-full min-w-0 px-2.5 py-1 text-xs rounded-[6px] border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-primary"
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
                  {t('projects.filterPic') || 'PIC'}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label={t('projects.searchPic')}
                  title={t('projects.searchPic')}
                  className="p-1 rounded-[6px] text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
                >
                  <Search size={13} />
                </button>
              </>
            )}
          </div>

          <div className="overflow-y-auto custom-scrollbar min-h-0 space-y-0.5">
            {/* All PIC */}
            <button
              type="button"
              onClick={() => {
                onChange(allKey);
                onClose();
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                value === allKey
                  ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                  : 'text-gray-700 dark:text-gray-300'
              }`}
            >
              <span className="truncate">{allLabel || t('projects.allPics')}</span>
              {value === allKey && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
            </button>

            {/* Assigned to Me */}
            {showMe && currentUserId && (
              <button
                type="button"
                onClick={() => {
                  onChange('me');
                  onClose();
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                  value === 'me'
                    ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                    : 'text-gray-700 dark:text-gray-300'
                }`}
              >
                <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
                  <Avatar name={currentUserName} src={currentUserAvatar || undefined} className="w-5 h-5 text-[9px]" />
                  <span className="truncate">{t('projects.picAssignedToMe')} ({currentUserName})</span>
                </div>
                {value === 'me' && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
              </button>
            )}

            {/* Unassigned */}
            {showUnassigned && (
              <button
                type="button"
                onClick={() => {
                  onChange('unassigned');
                  onClose();
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                  value === 'unassigned'
                    ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                    : 'text-gray-700 dark:text-gray-300'
                }`}
              >
                <div className="inline-grid grid-flow-col auto-cols-max items-center gap-2 min-w-0">
                  <div className="w-5 h-5 rounded-full border border-dashed border-gray-400 grid place-items-center text-[9px] text-gray-400">
                    ?
                  </div>
                  <span className="truncate">{t('projects.picUnassigned')}</span>
                </div>
                {value === 'unassigned' && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
              </button>
            )}

            {groupedPeople.length > 0 && <div className="h-px bg-gray-100 dark:bg-slate-700 my-1" />}

            {/* People List Grouped by Department */}
            <div className="grid gap-0.5">
              {groupedPeople.map(group => (
                <div key={group.isOther ? '__other__' : group.departmentName} className="grid gap-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-400 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2.5 pt-2 pb-1">
                    <span className="truncate">{group.departmentName}</span>
                    <span className="tabular-nums">{group.members.length}</span>
                  </div>
                  {group.members.map(p => {
                    const active = value === String(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onChange(String(p.id));
                          onClose();
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-[6px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer ${
                          active
                            ? 'font-bold text-primary dark:text-blue-400 bg-primary/5 dark:bg-primary/10'
                            : 'text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 min-w-0">
                          <Avatar name={p.name} src={p.avatar_url || undefined} className="w-5 h-5 text-[9px] shrink-0" />
                          <span className="truncate">{p.name}</span>
                        </div>
                        {active && <CheckCircle2 size={12} className="text-primary dark:text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </FilterPopover>
      )}
    </div>
  );
};
