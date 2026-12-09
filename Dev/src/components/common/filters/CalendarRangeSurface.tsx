import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from '../icons';
import { useTranslation } from '../../../i18n/translations';

export type CalendarTheme = 'amber' | 'emerald' | 'blue' | 'violet';

export interface CalendarQuickPreset {
  key: string;
  label: string;
  tone?: CalendarTheme;
}

export interface CalendarRangeSurfaceProps {
  calendarFilter: string;
  customStartDate: string;
  customEndDate: string;
  onSelectPreset: (preset: string) => void;
  onSelectCustomRange: (start: string, end: string) => void;
  onClear: () => void;
  onClose: () => void;
  title?: string;
  /** Optional custom quick-action presets (defaults to Ongoing / This Week / This Month) */
  presets?: CalendarQuickPreset[];
  /** Optional active period range displayed on calendar when a non-custom preset is active */
  displayStartDate?: string;
  displayEndDate?: string;
  /** Layout for footer quick presets: 'auto' (single compact row) or 'grid-3' (symmetrical 3-col grid for 5+ presets) */
  presetLayout?: 'auto' | 'grid-3';
  /** Whether clicking a preset immediately closes the popover (default: true) */
  closeOnPresetSelect?: boolean;
  /** Allow Apply button to remain enabled when a preset is active without custom draft (default: false) */
  allowApplyWithoutCustom?: boolean;
  /** Optional custom Clear button label */
  clearLabel?: string;
}

const MONTHS_VI = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
  'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
];
const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT_VI = [
  'Thg 1', 'Thg 2', 'Thg 3', 'Thg 4', 'Thg 5', 'Thg 6',
  'Thg 7', 'Thg 8', 'Thg 9', 'Thg 10', 'Thg 11', 'Thg 12',
];
const MONTHS_SHORT_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAYS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function parseIso(iso?: string): Date | null {
  if (!iso) return null;
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatShort(iso?: string): string {
  if (!iso) return '';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function diffDaysBetween(a: string, b: string): number {
  const da = parseIso(a);
  const db = parseIso(b);
  if (!da || !db) return 0;
  return Math.round(Math.abs(db.getTime() - da.getTime()) / 86400000);
}

function resolveTheme(
  _calendarFilter: string,
  _hasCustom: boolean,
  _effStart: string,
  _effEnd: string,
  _presets?: CalendarQuickPreset[],
): CalendarTheme {
  return 'blue';
}

export const CalendarRangeSurface: React.FC<CalendarRangeSurfaceProps> = ({
  calendarFilter,
  customStartDate,
  customEndDate,
  onSelectPreset,
  onSelectCustomRange,
  onClear,
  onClose,
  title,
  presets: customPresets,
  displayStartDate = '',
  displayEndDate = '',
  presetLayout = 'auto',
  closeOnPresetSelect = true,
  allowApplyWithoutCustom = false,
  clearLabel,
}) => {
  const { t, lang } = useTranslation();
  const isEn = lang === 'en';

  const anchorInitial = parseIso(customStartDate || displayStartDate) || new Date();
  const [viewYear, setViewYear] = useState(anchorInitial.getFullYear());
  const [viewMonth, setViewMonth] = useState(anchorInitial.getMonth());
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);
  const [tempStart, setTempStart] = useState(customStartDate || '');
  const [tempEnd, setTempEnd] = useState(customEndDate || '');
  const [activeField, setActiveField] = useState<'start' | 'end'>(
    customStartDate && !customEndDate ? 'end' : 'start',
  );
  const [hoverDate, setHoverDate] = useState('');

  useEffect(() => {
    setTempStart(customStartDate || '');
    setTempEnd(customEndDate || '');
    setActiveField(customStartDate && !customEndDate ? 'end' : 'start');
    setHoverDate('');
    const d = parseIso(customStartDate || displayStartDate);
    if (d) {
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
  }, [customStartDate, customEndDate, displayStartDate, calendarFilter]);

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const hasCustomDraft = Boolean(tempStart || tempEnd);
  const hasAppliedCustom = Boolean(customStartDate || customEndDate);
  const isCustomMode = hasCustomDraft || hasAppliedCustom;
  const previewing = Boolean(tempStart && !tempEnd && hoverDate);

  const effStart = previewing
    ? hoverDate < tempStart
      ? hoverDate
      : tempStart
    : hasCustomDraft
      ? tempStart
      : displayStartDate;

  const effEnd = previewing
    ? hoverDate < tempStart
      ? tempStart
      : hoverDate
    : hasCustomDraft
      ? tempEnd
      : displayEndDate;

  const quickPresets = useMemo<CalendarQuickPreset[]>(
    () =>
      customPresets ?? [
        { key: 'ongoing', label: t('projects.dateOngoing'), tone: 'emerald' },
        { key: 'this_week', label: t('projects.dateThisWeek'), tone: 'blue' },
        { key: 'this_month', label: t('projects.dateThisMonth'), tone: 'violet' },
      ],
    [customPresets, t],
  );

  const theme = resolveTheme(
    calendarFilter,
    isCustomMode,
    effStart,
    effEnd,
    quickPresets,
  );

  const badgeInfo = useMemo(() => {
    if (previewing && effStart && effEnd) {
      const span = diffDaysBetween(effStart, effEnd);
      const label =
        span === 0
          ? isEn
            ? '1 day'
            : '1 ngày'
          : isEn
            ? `${span} days`
            : `${span} ngày`;
      return { text: label, empty: false };
    }
    if (tempStart && !tempEnd) {
      return { text: isEn ? 'Pick end date' : 'Chọn ngày kết thúc', empty: false };
    }
    if (!hasCustomDraft && !hasAppliedCustom && calendarFilter !== 'all') {
      const activePreset = quickPresets.find((p) => p.key === calendarFilter);
      if (activePreset) return { text: activePreset.label, empty: false };
    }
    if (effStart && effEnd) {
      const span = diffDaysBetween(effStart, effEnd);
      const label =
        span === 0
          ? isEn
            ? '1 day'
            : '1 ngày'
          : isEn
            ? `${span} days`
            : `${span} ngày`;
      return { text: label, empty: false };
    }
    return { text: isEn ? 'Add dates' : 'Chọn ngày', empty: true };
  }, [previewing, effStart, effEnd, tempStart, tempEnd, hasCustomDraft, hasAppliedCustom, calendarFilter, quickPresets, isEn]);

  const firstDayOfWeek = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1).getDay();
    return (first + 6) % 7;
  }, [viewYear, viewMonth]);

  const daysInMonth = useMemo(
    () => new Date(viewYear, viewMonth + 1, 0).getDate(),
    [viewYear, viewMonth],
  );

  const prevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (showMonthYearPicker) {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (showMonthYearPicker) {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDayClick = (dateStr: string) => {
    if (!tempStart || (tempStart && tempEnd && activeField === 'start')) {
      setTempStart(dateStr);
      setTempEnd('');
      setActiveField('end');
      return;
    }
    if (dateStr < tempStart) {
      setTempEnd(tempStart);
      setTempStart(dateStr);
    } else {
      setTempEnd(dateStr);
    }
    setActiveField('start');
    setHoverDate('');
  };

  const handleApply = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (tempStart) {
      onSelectCustomRange(tempStart, tempEnd || tempStart);
      onClose();
      return;
    }
    if (allowApplyWithoutCustom) {
      onClose();
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setTempStart('');
    setTempEnd('');
    setHoverDate('');
    setActiveField('start');
    onClear();
    if (closeOnPresetSelect) {
      onClose();
    }
  };

  const hasSpan = Boolean(effStart && effEnd && effEnd > effStart);
  const indicatorCol = activeField === 'end' || (tempStart && !tempEnd) ? 1 : 0;
  const shownStart = hasCustomDraft ? tempStart : displayStartDate;
  const shownEnd = hasCustomDraft ? tempEnd : displayEndDate;

  return (
    <div
      className={`cal-popup cal-surface-embed theme-${theme}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* 1. Header: Title + Live Animated Pill Badge */}
      <div className="cal-trip-header">
        <div className="cal-trip-title">
          {title || t('projects.filterCalendar')}
        </div>
        <div className="cal-header-right">
          <span
            key={badgeInfo.text}
            className={`cal-trip-badge ${badgeInfo.empty ? 'cal-trip-badge-empty' : 'cal-trip-badge-pop'}`}
          >
            {badgeInfo.text}
          </span>
        </div>
      </div>

      {/* 2. Inner Crisp Card (Start/End + Gliding Underline + Two-Tone Month + 7-Col Capsule Grid) */}
      <div className="cal-inner-card">
        <div className="cal-inputs-row cal-inputs-range">
          <button
            type="button"
            className={`cal-input-box ${indicatorCol === 0 ? 'is-active' : ''}`}
            onClick={() => {
              setActiveField('start');
              const d = parseIso(shownStart);
              if (d) {
                setViewYear(d.getFullYear());
                setViewMonth(d.getMonth());
              }
            }}
          >
            <span className="cal-input-label">{t('projects.startDate')}</span>
            <span className={`cal-input-val ${!shownStart ? 'empty' : ''}`}>
              {shownStart ? formatShort(shownStart) : isEn ? 'Add date' : 'Chọn ngày'}
            </span>
          </button>

          <span className="cal-inputs-divider" aria-hidden="true" />

          <button
            type="button"
            className={`cal-input-box ${indicatorCol === 1 ? 'is-active' : ''}`}
            onClick={() => {
              setActiveField('end');
              const d = parseIso(shownEnd);
              if (d) {
                setViewYear(d.getFullYear());
                setViewMonth(d.getMonth());
              }
            }}
          >
            <span className="cal-input-label">{t('projects.endDate')}</span>
            <span className={`cal-input-val ${!shownEnd ? 'empty' : ''}`}>
              {shownEnd ? formatShort(shownEnd) : isEn ? 'Add date' : 'Chọn ngày'}
            </span>
          </button>

          <span
            className="cal-active-indicator"
            style={{
              transform: `translateX(${indicatorCol === 1 ? 'calc(100% + 11px)' : '0'})`,
            }}
            aria-hidden="true"
          />
        </div>

        <div className="cal-matrix-header">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMonthYearPicker((v) => !v);
            }}
            aria-expanded={showMonthYearPicker}
            title={isEn ? 'Select month & year' : 'Chọn nhanh tháng & năm'}
            className="cal-month-title inline-grid grid-flow-col auto-cols-max items-center gap-1 px-1.5 py-0.5 -ml-1.5 rounded-[7px] hover:bg-slate-100/90 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <span className="cal-month-name">
              {(isEn ? MONTHS_EN : MONTHS_VI)[viewMonth]}
            </span>{' '}
            <span className="cal-month-year">{viewYear}</span>
            <ChevronDown
              size={12}
              className={`text-slate-400 transition-transform duration-200 ${showMonthYearPicker ? 'rotate-180' : ''}`}
            />
          </button>
          <div className="cal-nav-group">
            <button
              type="button"
              onClick={prevMonth}
              className="cal-nav"
              aria-label={
                showMonthYearPicker
                  ? isEn ? 'Previous year' : 'Năm trước'
                  : isEn ? 'Previous month' : 'Tháng trước'
              }
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="cal-nav"
              aria-label={
                showMonthYearPicker
                  ? isEn ? 'Next year' : 'Năm sau'
                  : isEn ? 'Next month' : 'Tháng tiếp theo'
              }
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>

        {showMonthYearPicker ? (
          <div className="py-1.5 grid gap-1.5" onClick={(e) => e.stopPropagation()}>
            <div className="grid grid-cols-5 gap-1">
              {[viewYear - 2, viewYear - 1, viewYear, viewYear + 1, viewYear + 2].map((yr) => {
                const active = yr === viewYear;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewYear(yr);
                    }}
                    className={`py-1.5 rounded-[7px] text-[11px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#002e6d] text-white dark:bg-sky-500 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-1.5 mt-2">
              {(isEn ? MONTHS_SHORT_EN : MONTHS_SHORT_VI).map((mLabel, mIdx) => {
                const active = mIdx === viewMonth;
                return (
                  <button
                    key={mLabel}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewMonth(mIdx);
                      setShowMonthYearPicker(false);
                    }}
                    className={`py-2 rounded-[8px] text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#002e6d] text-white border-[#002e6d] dark:bg-sky-500 dark:border-sky-500 dark:text-white shadow-2xs'
                        : 'bg-slate-50/80 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700/60 hover:bg-blue-50 dark:hover:bg-sky-950/50 hover:border-blue-300/70 dark:hover:border-sky-500/40'
                    }`}
                  >
                    {mLabel}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            <div className="cal-weekdays">
              {(isEn ? WEEKDAYS_EN : WEEKDAYS_VI).map((d, idx) => (
                <span key={`${d}-${idx}`}>{d}</span>
              ))}
            </div>

            <div className="cal-grid" onMouseLeave={() => setHoverDate('')}>
          {Array.from({ length: firstDayOfWeek }).map((_, i) => (
            <span key={`empty-${i}`} className="cal-day cal-empty" aria-hidden="true" />
          ))}

          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const colIdx = (firstDayOfWeek + day - 1) % 7;
            const isRowStart = colIdx === 0;
            const isRowEnd = colIdx === 6;
            const isToday = dateStr === todayStr;

            const isSelectedStart = previewing
              ? dateStr === tempStart
              : Boolean(effStart) && dateStr === effStart;
            const isSelectedEnd = !previewing && Boolean(effEnd) && dateStr === effEnd;
            const isHoverEnd = previewing && dateStr === hoverDate && dateStr !== tempStart;
            const isRangeStart = hasSpan && dateStr === effStart;
            const isRangeEnd = hasSpan && dateStr === effEnd;
            const isInRange = hasSpan && dateStr > effStart && dateStr < effEnd;

            const classes = [
              'cal-day',
              isToday ? 'cal-today' : '',
              isRowStart ? 'cal-row-start' : '',
              isRowEnd ? 'cal-row-end' : '',
              hasSpan ? 'cal-has-range' : '',
              isSelectedStart || isSelectedEnd ? 'cal-selected' : '',
              isRangeStart ? 'cal-start' : '',
              isRangeEnd ? 'cal-end' : '',
              isInRange ? (previewing ? 'cal-in-range cal-hover-range' : 'cal-in-range') : '',
              isHoverEnd ? 'cal-hover-end' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={day}
                type="button"
                onClick={() => handleDayClick(dateStr)}
                onMouseEnter={() => tempStart && !tempEnd && setHoverDate(dateStr)}
                className={classes}
              >
                <span className="cal-day-num">{day}</span>
              </button>
            );
          })}
            </div>
          </>
        )}
      </div>

      {/* 3. Footer Tray: Compact Quick Filter Pills + Clear */}
      {presetLayout === 'grid-3' ? (
        <div className="cal-footer" data-layout="grid-3">
          {quickPresets.map((opt) => {
            const active = calendarFilter === opt.key && !hasAppliedCustom && !hasCustomDraft;
            const tone = opt.tone || 'blue';
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setTempStart('');
                  setTempEnd('');
                  setHoverDate('');
                  onSelectPreset(opt.key);
                  if (closeOnPresetSelect) onClose();
                }}
                className={`cal-preset ${active ? `active preset-${tone}` : ''}`}
              >
                {opt.label}
              </button>
            );
          })}
          <button type="button" onClick={handleClear} className="cal-clear">
            {clearLabel || (isEn ? 'Clear' : 'Xóa')}
          </button>
        </div>
      ) : (
        <div className="cal-footer">
          <div className="cal-presets" data-cols="auto">
            {quickPresets.map((opt) => {
              const active = calendarFilter === opt.key && !hasAppliedCustom && !hasCustomDraft;
              const tone = opt.tone || 'blue';
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setTempStart('');
                    setTempEnd('');
                    setHoverDate('');
                    onSelectPreset(opt.key);
                    if (closeOnPresetSelect) onClose();
                  }}
                  className={`cal-preset ${active ? `active preset-${tone}` : ''}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button type="button" onClick={handleClear} className="cal-clear">
            {clearLabel || (isEn ? 'Clear' : 'Xóa')}
          </button>
        </div>
      )}

      {/* 4. Compact Full-width Themed Apply CTA */}
      <button
        type="button"
        onClick={handleApply}
        disabled={!allowApplyWithoutCustom && !tempStart}
        className="cal-apply"
      >
        {isEn ? 'Apply' : 'Áp dụng'}
      </button>
    </div>
  );
};
