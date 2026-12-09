import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FilterPopover } from './filters/FilterPopover';
import { CalendarRangeSurface } from './filters/CalendarRangeSurface';
import { Avatar } from './Avatar';
import { Check, Lock, Search, X } from './icons';
import { useTranslation } from '../../i18n/translations';
import { getStatusLabel } from '../../utils/statusTheme';
import { canCloseOrCancelTask, isRestrictedClosingStatus } from '../../lib/roleScope';
import { useAuthStore } from '../../store/authStore';

export interface QuickPersonOption {
  id: string | number;
  name: string;
  avatar_url?: string | null;
  departmentName?: string | null;
}

export const InlineDirectText: React.FC<{
  value: string;
  canEdit?: boolean;
  disableOnMobile?: boolean;
  inputType?: 'text' | 'number';
  minNumber?: number;
  displayText?: string;
  title?: string;
  className?: string;
  inputClassName?: string;
  onEditingChange?: (editing: boolean) => void;
  onSave: (value: string) => Promise<unknown> | unknown;
}> = ({
  value,
  canEdit = true,
  disableOnMobile = false,
  inputType = 'text',
  minNumber = 0,
  displayText,
  title,
  className = '',
  inputClassName = '',
  onEditingChange,
  onSave,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1279px)').matches : false
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!disableOnMobile || typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1279px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [disableOnMobile]);

  const effectiveCanEdit = canEdit && !(disableOnMobile && isMobileViewport);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    onEditingChange?.(editing);
  }, [editing, onEditingChange]);

  useEffect(() => {
    if (editing) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 10);
      return () => window.clearTimeout(id);
    }
  }, [editing]);

  const commit = async () => {
    if (saving) return;
    const trimmed = draft.trim();
    if (inputType === 'text' && !trimmed) {
      setDraft(value);
      setEditing(false);
      return;
    }
    const nextVal = inputType === 'number' ? String(Math.max(minNumber, Number(draft || 0))) : trimmed;
    if (nextVal === String(value).trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(nextVal);
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  if (editing && effectiveCanEdit) {
    return (
      <input
        ref={inputRef}
        type={inputType}
        min={inputType === 'number' ? minNumber : undefined}
        value={draft}
        disabled={saving}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(value);
            setEditing(false);
          }
        }}
        className={`w-full min-w-[64px] px-1.5 py-0.5 rounded-[6px] border border-blue-400/80 dark:border-sky-400/70 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white outline-none shadow-2xs ${inputClassName}`}
      />
    );
  }

  if (!effectiveCanEdit) {
    return <span className={className} title={title}>{displayText ?? value}</span>;
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(value);
        setEditing(true);
      }}
      title={title}
      className="inline-grid grid-cols-[minmax(0,1fr)] justify-self-start w-max max-w-full text-left cursor-pointer rounded-[5px] px-1 hover:bg-blue-100/65 dark:hover:bg-sky-400/15 transition-colors"
    >
      <span className={`block min-w-0 ${className}`}>{displayText ?? value}</span>
    </button>
  );
};

export const InlinePriorityPopover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  value: string;
  align?: 'left' | 'right';
  onSelect: (priority: string) => Promise<unknown> | unknown;
  onClose: () => void;
}> = ({ anchorRef, value, align = 'left', onSelect, onClose }) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const panelRef = useRef<HTMLDivElement>(null);
  const current = (value || 'medium').toLowerCase();
  const options = [
    { value: 'urgent', label: isEn ? 'Urgent' : 'Khẩn cấp', dot: 'bg-red-500', pill: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25' },
    { value: 'high', label: isEn ? 'High' : 'Cao', dot: 'bg-rose-500', pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25' },
    { value: 'medium', label: isEn ? 'Medium' : 'Trung bình', dot: 'bg-amber-500', pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25' },
    { value: 'low', label: isEn ? 'Low' : 'Thấp', dot: 'bg-blue-500', pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25' },
  ];

  return (
    <FilterPopover
      anchorRef={anchorRef as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      align={align}
      onClose={onClose}
      className="w-40 p-1.5 grid gap-0.5"
    >
      {options.map((opt) => {
        const selected = current === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              onClose();
              if (!selected) await onSelect(opt.value);
            }}
            className={`w-full text-left px-2 py-1.5 rounded-[7px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border border-transparent transition-colors cursor-pointer ${
              selected
                ? 'bg-primary/5 dark:bg-primary/15'
                : 'hover:bg-slate-100/80 dark:hover:bg-sky-400/15'
            }`}
          >
            <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-fit max-w-full justify-self-start whitespace-nowrap ${opt.pill}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opt.dot}`} />
              <span className="truncate">{opt.label}</span>
            </span>
            {selected && <Check size={12} className="text-primary dark:text-blue-400 shrink-0" />}
          </button>
        );
      })}
    </FilterPopover>
  );
};

export const InlineStatusPopover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  value: string;
  options?: { value: string; label?: string }[];
  allowClosingOverride?: boolean;
  align?: 'left' | 'right';
  onSelect: (status: string) => Promise<unknown> | unknown;
  onClose: () => void;
}> = ({
  anchorRef,
  value,
  options: optionsProp,
  allowClosingOverride = false,
  align = 'left',
  onSelect,
  onClose,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const profile = useAuthStore((s) => s.profile);
  const panelRef = useRef<HTMLDivElement>(null);
  const canOperateClosing = canCloseOrCancelTask(profile, { isPhasePic: allowClosingOverride });
  const current = (value || 'planning').toLowerCase();

  const defaultOptions = [
    { value: 'draft', label: getStatusLabel('draft', lang) },
    { value: 'planning', label: getStatusLabel('planning', lang) },
    { value: 'active', label: getStatusLabel('active', lang) },
    { value: 'pending_approval', label: getStatusLabel('pending_approval', lang) },
    { value: 'on_hold', label: getStatusLabel('on_hold', lang) },
    { value: 'completed', label: getStatusLabel('completed', lang) },
  ];

  const options = optionsProp || defaultOptions;
  const pillToneFor = (val: string): { pill: string; dot: string } => {
    const norm = (val || '').toLowerCase().trim().replace(/[ _]+/g, '-');
    if (norm === 'planning') {
      return { pill: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/25', dot: 'bg-purple-500' };
    }
    if (['draft', 'todo', 'to-do', 'not-started'].includes(norm)) {
      return { pill: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/25', dot: 'bg-slate-400' };
    }
    if (['active', 'in-progress', 'doing'].includes(norm)) {
      return { pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25', dot: 'bg-sky-500' };
    }
    if (['pending-approval', 'in-qa', 'in-review', 'review'].includes(norm)) {
      return { pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25', dot: 'bg-amber-500' };
    }
    if (['on-hold', 'paused', 'holding'].includes(norm)) {
      return { pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25', dot: 'bg-rose-500' };
    }
    if (['completed', 'done', 'complete'].includes(norm)) {
      return { pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25', dot: 'bg-emerald-500' };
    }
    return { pill: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/25', dot: 'bg-slate-400' };
  };

  return (
    <FilterPopover
      anchorRef={anchorRef as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      align={align}
      onClose={onClose}
      className="w-[192px] p-1.5 grid gap-0.5"
    >
      {options.map((opt) => {
        const selected = current === opt.value;
        const restricted = !canOperateClosing && isRestrictedClosingStatus(opt.value);
        const tone = pillToneFor(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            disabled={restricted}
            onClick={async (e) => {
              e.stopPropagation();
              if (restricted) return;
              onClose();
              if (!selected) await onSelect(opt.value);
            }}
            className={`w-full text-left px-2 py-1.5 rounded-[7px] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border border-transparent transition-colors ${
              restricted
                ? 'opacity-45 cursor-not-allowed text-slate-400'
                : selected
                  ? 'bg-primary/8 dark:bg-blue-950/40 cursor-pointer'
                  : 'hover:bg-slate-100/80 dark:hover:bg-sky-400/15 cursor-pointer'
            }`}
          >
            <span className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border w-fit max-w-full justify-self-start whitespace-nowrap ${tone.pill}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`} />
              <span className="truncate">{opt.label || getStatusLabel(opt.value, lang)}</span>
            </span>
            {restricted ? (
              <Lock size={11} className="text-gray-400 justify-self-end" />
            ) : selected ? (
              <Check size={12} className="text-primary dark:text-blue-400 shrink-0" />
            ) : (
              <span className="w-3" />
            )}
          </button>
        );
      })}
      {!canOperateClosing && (
        <div className="px-2 py-1 text-[10px] text-slate-400 dark:text-slate-500">
          {isEn ? 'Leader/Admin required to close' : 'Cần quyền Leader/Admin để hoàn thành'}
        </div>
      )}
    </FilterPopover>
  );
};

export const InlineDatePopover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  startDate?: string | null;
  endDate?: string | null;
  mode?: 'single' | 'range';
  align?: 'left' | 'right';
  onSave: (start: string, end: string) => Promise<unknown> | unknown;
  onClose: () => void;
}> = ({
  anchorRef,
  startDate,
  endDate,
  mode = 'range',
  align = 'left',
  onSave,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const normStart = startDate ? String(startDate).slice(0, 10) : '';
  const normEnd = endDate ? String(endDate).slice(0, 10) : '';

  return (
    <FilterPopover
      anchorRef={anchorRef as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      align={align}
      onClose={onClose}
      className="p-0 overflow-hidden"
    >
      <CalendarRangeSurface
        calendarFilter="custom"
        customStartDate={mode === 'single' ? normEnd || normStart : normStart}
        customEndDate={mode === 'single' ? normEnd || normStart : normEnd}
        presets={[]}
        allowApplyWithoutCustom={false}
        onSelectPreset={() => {}}
        onSelectCustomRange={(s, e) => {
          void onSave(s, e || s);
        }}
        onClear={() => {
          void onSave('', '');
        }}
        onClose={onClose}
      />
    </FilterPopover>
  );
};

export const InlinePeoplePopover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  people: QuickPersonOption[];
  selectedIds: string[];
  subSelectedIds?: string[];
  multiple?: boolean;
  showPrimarySubRoles?: boolean;
  entityKind?: 'project' | 'campaign';
  title?: string;
  align?: 'left' | 'right';
  onSave: (ids: string[]) => Promise<unknown> | unknown;
  onSaveRoles?: (picIds: string[], subIds: string[]) => Promise<unknown> | unknown;
  onClose: () => void;
}> = ({
  anchorRef,
  people,
  selectedIds,
  subSelectedIds = [],
  multiple = false,
  showPrimarySubRoles = false,
  entityKind = 'project',
  title,
  align = 'left',
  onSave,
  onSaveRoles,
  onClose,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === 'en';
  const panelRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draftIds, setDraftIds] = useState<string[]>(() => Array.from(new Set(selectedIds.map(String))));
  const [draftSubIds, setDraftSubIds] = useState<string[]>(() => Array.from(new Set(subSelectedIds.map(String))));
  const [saving, setSaving] = useState(false);

  const initialPicSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);
  const initialSubSet = useMemo(() => new Set(subSelectedIds.map(String)), [subSelectedIds]);
  const sortedPeople = useMemo(() => {
    if (initialPicSet.size === 0 && initialSubSet.size === 0) return people;
    return [...people].sort((a, b) => {
      const aId = String(a.id);
      const bId = String(b.id);
      const aRank = initialPicSet.has(aId) ? 0 : initialSubSet.has(aId) ? 1 : 2;
      const bRank = initialPicSet.has(bId) ? 0 : initialSubSet.has(bId) ? 1 : 2;
      return aRank - bRank;
    });
  }, [people, initialPicSet, initialSubSet]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedPeople;
    return sortedPeople.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.departmentName && p.departmentName.toLowerCase().includes(q))
    );
  }, [sortedPeople, query]);

  const toggleOrSelect = async (id: string) => {
    if (!multiple) {
      if (saving) return;
      setSaving(true);
      try {
        await onSave([id]);
        onClose();
      } finally {
        setSaving(false);
      }
      return;
    }
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    if (showPrimarySubRoles) {
      setDraftSubIds((prev) => prev.filter((x) => x !== id));
    }
  };

  const toggleSubRole = (id: string) => {
    setDraftSubIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setDraftIds((prev) => prev.filter((x) => x !== id));
  };

  const handleApplyMultiple = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (onSaveRoles) {
        await onSaveRoles(draftIds, draftSubIds);
      } else {
        await onSave(draftIds);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <FilterPopover
      anchorRef={anchorRef as React.RefObject<HTMLDivElement | null>}
      panelRef={panelRef}
      align={align}
      onClose={onClose}
      className="w-[min(18.5rem,calc(100vw-24px))] p-2 grid grid-rows-[auto_minmax(0,1fr)_auto] gap-1.5"
    >
      <div className="px-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-h-[28px]">
        {searchOpen ? (
          <>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isEn ? 'Search member...' : 'Tìm thành viên...'}
              autoFocus
              className="w-full min-w-0 px-2.5 py-1 text-xs rounded-[7px] border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/75 text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSearchOpen(false);
              }}
              aria-label={isEn ? 'Close search' : 'Đóng tìm kiếm'}
              className="p-1 rounded-[6px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
            >
              <X size={12} />
            </button>
          </>
        ) : (
          <>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              {title || (isEn ? 'Assignee' : 'Người phụ trách')}
            </span>
            <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 shrink-0">
              {showPrimarySubRoles && (
                <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                  {isEn ? 'Choose PIC / SUB' : 'Chọn PIC / SUB'}
                </span>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label={isEn ? 'Search member...' : 'Tìm thành viên...'}
                title={isEn ? 'Search member...' : 'Tìm thành viên...'}
                className="p-1 rounded-[6px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer shrink-0"
              >
                <Search size={13} />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="max-h-56 overflow-y-auto custom-scrollbar dashboard-scroll-surface rounded-[8px] border border-slate-200/70 dark:border-slate-700/60 bg-slate-50/45 dark:bg-slate-900/35 p-1 grid gap-0.5">
        {filtered.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-400">
            {isEn ? 'No matching members' : 'Không có thành viên phù hợp'}
          </div>
        ) : (
          filtered.map((person) => {
            const idStr = String(person.id);
            const isPic = draftIds.includes(idStr);
            const isSub = showPrimarySubRoles && draftSubIds.includes(idStr);
            const active = isPic || isSub;
            const subActiveClass =
              entityKind === 'campaign'
                ? 'bg-amber-500/15 text-amber-700 border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/50'
                : 'bg-violet-500/15 text-violet-700 border-violet-400/50 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-400/50';
            const subIdleHoverClass =
              entityKind === 'campaign'
                ? 'hover:bg-amber-100/65 hover:text-amber-700 hover:border-amber-300/75 dark:hover:bg-amber-400/15 dark:hover:text-amber-300 dark:hover:border-amber-300/30'
                : 'hover:bg-violet-100/65 hover:text-violet-700 hover:border-violet-300/75 dark:hover:bg-violet-400/15 dark:hover:text-violet-300 dark:hover:border-violet-300/30';

            if (showPrimarySubRoles) {
              return (
                <div
                  key={idStr}
                  className={`w-full px-2 py-1.5 rounded-[7px] text-xs grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border border-transparent transition-colors ${
                    active
                      ? 'bg-primary/10 text-primary dark:text-blue-300 dark:bg-blue-950/40 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleOrSelect(idStr);
                    }}
                    className="min-w-0 text-left grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 cursor-pointer"
                  >
                    <Avatar name={person.name} src={person.avatar_url || undefined} className="w-5 h-5 text-[9px]" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{person.name}</div>
                      {person.departmentName && (
                        <div className="truncate text-[10px] text-slate-400">{person.departmentName}</div>
                      )}
                    </div>
                  </button>
                  <div className="inline-grid grid-flow-col auto-cols-max items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-pressed={isPic}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleOrSelect(idStr);
                      }}
                      className={`px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-bold uppercase border transition-colors cursor-pointer ${
                        isPic
                          ? 'bg-blue-500/15 text-blue-700 border-blue-400/50 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-400/50'
                          : 'bg-transparent text-slate-400 dark:text-slate-500 border-slate-200/80 dark:border-slate-700/70 hover:bg-blue-100/65 hover:text-blue-700 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:text-sky-300 dark:hover:border-sky-300/30'
                      }`}
                    >
                      PIC
                    </button>
                    <button
                      type="button"
                      aria-pressed={isSub}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSubRole(idStr);
                      }}
                      className={`px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-bold uppercase border transition-colors cursor-pointer ${
                        isSub
                          ? subActiveClass
                          : `bg-transparent text-slate-400 dark:text-slate-500 border-slate-200/80 dark:border-slate-700/70 ${subIdleHoverClass}`
                      }`}
                    >
                      SUB
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={idStr}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleOrSelect(idStr);
                }}
                className={`w-full text-left px-2 py-1.5 rounded-[7px] text-xs grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border border-transparent transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary dark:text-blue-300 dark:bg-blue-950/40 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30'
                }`}
              >
                <Avatar name={person.name} src={person.avatar_url || undefined} className="w-5 h-5 text-[9px]" />
                <div className="min-w-0">
                  <div className="truncate font-medium">{person.name}</div>
                  {person.departmentName && (
                    <div className="truncate text-[10px] text-slate-400">{person.departmentName}</div>
                  )}
                </div>
                {active && <Check size={13} className="shrink-0 text-primary dark:text-blue-400" />}
              </button>
            );
          })
        )}
      </div>

      {multiple && (
        <div className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-flow-col auto-cols-max items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-[6px] text-[11px] font-semibold text-slate-600 dark:text-slate-300 border border-transparent hover:bg-blue-100/65 hover:border-blue-300/75 dark:hover:bg-sky-400/15 dark:hover:border-sky-300/30 transition-colors cursor-pointer"
          >
            {isEn ? 'Cancel' : 'Hủy'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleApplyMultiple()}
            className="px-3 py-1 rounded-[6px] text-[11px] font-bold bg-[#002e6d] hover:bg-[#002150] dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-45 cursor-pointer"
          >
            {saving ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Apply' : 'Áp dụng')}
          </button>
        </div>
      )}
    </FilterPopover>
  );
};
