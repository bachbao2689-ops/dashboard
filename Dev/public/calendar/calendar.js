/* ── Dashboard K COFFEE Unified Calendar Picker (UX:UI calendar.mp4 Standard) ── */
const calMonths = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
  'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
];
const calDays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
let _calState = null;

function _calStartOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function _calParseLocal(s) {
  if (!s) return null;
  const p = String(s).trim().split(/[-/]/);
  if (p.length === 3) {
    if (p[0].length === 4) return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (p[2].length === 4) return new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : _calStartOfDay(d);
}

function _calValidDate(v) {
  const d = _calParseLocal(v);
  return d && !Number.isNaN(d.getTime()) ? _calStartOfDay(d) : null;
}

function _calShortLabel(d) {
  if (!d) return 'Chọn ngày';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function _calFullLabel(d) {
  if (!d) return 'Chọn ngày';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function _calResolveTheme() {
  return 'blue';
}

function openCalendar(opts, event) {
  const { displayId, startId, endId, mode = 'range', minDate, maxDate, title } = opts || {};
  const inputEl = document.getElementById(displayId);
  if (!inputEl) return;
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();

  const startEl = startId ? document.getElementById(startId) : null;
  const endEl = endId ? document.getElementById(endId) : null;

  const displayDates = (inputEl.value || '').split(/\s+[-–]\s+/);
  const sDate = _calValidDate(startEl?.value || displayDates[0]);
  const eDate =
    mode === 'range'
      ? _calValidDate(endEl?.value || displayDates[1])
      : null;
  const initDate = sDate || _calStartOfDay(new Date());

  _calState = {
    month: initDate.getMonth(),
    year: initDate.getFullYear(),
    start: sDate,
    end: eDate,
    preset: null,
    activeField: sDate && !eDate && mode === 'range' ? 'end' : 'start',
    displayId,
    startId,
    endId,
    mode,
    title: title || (mode === 'range' ? 'Khoảng ngày' : 'Chọn ngày'),
    minDate: _calValidDate(minDate),
    maxDate: _calValidDate(maxDate),
    hover: null,
    lastBadgeText: '',
    compact: !!inputEl.closest('.tw-create-body'),
  };

  let dropdown = document.getElementById('cal-dropdown');
  if (!dropdown) {
    dropdown = document.createElement('div');
    dropdown.id = 'cal-dropdown';
    dropdown.className = 'cal-dropdown';
    dropdown.setAttribute('popover', 'manual');
    dropdown.setAttribute('role', 'dialog');
    dropdown.setAttribute('aria-label', 'Chọn ngày');
    document.body.appendChild(dropdown);
    document.addEventListener('mousedown', (e) => {
      if (_calState && !dropdown.contains(e.target) && e.target.id !== _calState.displayId) {
        calSave();
      }
    });
  }

  dropdown.innerHTML = `<div class="cal-popup">
    <div class="cal-trip-header">
      <div class="cal-trip-title" id="cal-popup-title">${_calState.title}</div>
      <div class="cal-header-right">
        <div id="cal-badge-container"></div>
      </div>
    </div>
    <div class="cal-inner-card">
      <div class="cal-inputs-row" id="cal-inputs-container"></div>
      <div class="cal-matrix-header">
        <div class="cal-month-title" id="cal-title"></div>
        <div class="cal-nav-group">
          <button type="button" onclick="calNav(-1)" class="cal-nav" aria-label="Tháng trước">${icon('left')}</button>
          <button type="button" onclick="calNav(1)" class="cal-nav" aria-label="Tháng tiếp theo">${icon('right')}</button>
        </div>
      </div>
      <div class="cal-weekdays">${calDays.map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grid" id="cal-grid" onmouseleave="calHover()"></div>
    </div>
    <div class="cal-footer">
      <div class="cal-presets" id="cal-presets-container"></div>
      <button type="button" class="cal-clear" onclick="calClear()">Xóa</button>
    </div>
    <button type="button" class="cal-apply" onclick="calSave()">Áp dụng</button>
  </div>`;

  const parent = inputEl.closest('dialog') || document.body;
  parent.appendChild(dropdown);
  dropdown.style.position = 'fixed';
  dropdown.style.right = 'auto';
  dropdown.classList.add('cal-open');
  if (dropdown.showPopover && !dropdown.matches(':popover-open')) dropdown.showPopover();
  _calState.fullRender = true;
  calRender();
}

document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' && _calState) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = _calState.displayId;
      closeCalendar();
      document.getElementById(id)?.focus();
    }
  },
  true,
);

function closeCalendar() {
  const o = document.getElementById('cal-dropdown');
  if (o) {
    if (o.hidePopover && o.matches(':popover-open')) o.hidePopover();
    o.classList.remove('cal-open');
  }
  _calState = null;
}

function calNav(dir) {
  if (!_calState) return;
  _calState.month += dir;
  if (_calState.month > 11) {
    _calState.month = 0;
    _calState.year++;
  }
  if (_calState.month < 0) {
    _calState.month = 11;
    _calState.year--;
  }
  _calState.fullRender = true;
  calRender();
}

function calFocusField(field) {
  if (!_calState || _calState.mode !== 'range') return;
  _calState.activeField = field === 'end' ? 'end' : 'start';
  if (field === 'start' && _calState.start) {
    _calState.month = _calState.start.getMonth();
    _calState.year = _calState.start.getFullYear();
    _calState.fullRender = true;
  } else if (field === 'end' && _calState.end) {
    _calState.month = _calState.end.getMonth();
    _calState.year = _calState.end.getFullYear();
    _calState.fullRender = true;
  }
  calRender();
}

function calHover(y, m, d) {
  if (!_calState) return;
  const next = y !== undefined ? new Date(y, m, d) : null;
  const prevT = _calState.hover ? _calState.hover.getTime() : 0;
  const nextT = next ? next.getTime() : 0;
  if (prevT === nextT) return;
  _calState.hover = next;
  if (_calState.mode === 'range' && _calState.start && !_calState.end) {
    calRender();
  }
}

function calPreset(key) {
  if (!_calState) return;
  const today = _calStartOfDay(new Date());
  const single = _calState.mode !== 'range';
  let s = new Date(today);
  let e = new Date(today);

  if (single) {
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    if (key === 'this_week') s = weekEnd;
    else if (key === 'this_month') s = monthEnd;
    e = null;
  } else {
    const base = key === 'today' ? today : _calState.start ? new Date(_calState.start) : today;
    s = new Date(base);
    e = new Date(base);
    if (key === 'today') e.setDate(e.getDate());
    else if (key === '3days') e.setDate(e.getDate() + 3);
    else if (key === '1week') e.setDate(e.getDate() + 7);
    else if (key === '2weeks') e.setDate(e.getDate() + 14);
  }

  if (_calState.minDate) {
    if (s < _calState.minDate) s = new Date(_calState.minDate);
    if (e && e < _calState.minDate) e = new Date(_calState.minDate);
  }
  if (_calState.maxDate) {
    if (s > _calState.maxDate) s = new Date(_calState.maxDate);
    if (e && e > _calState.maxDate) e = new Date(_calState.maxDate);
  }

  _calState.start = s;
  _calState.end = single ? null : e;
  _calState.preset = key;
  _calState.activeField = 'start';
  if (_calState.month !== s.getMonth() || _calState.year !== s.getFullYear()) {
    _calState.month = s.getMonth();
    _calState.year = s.getFullYear();
    _calState.fullRender = true;
  }
  calRender();
}

function calClear() {
  if (!_calState) return;
  _calState.preset = null;
  _calState.start = null;
  _calState.end = null;
  _calState.hover = null;
  _calState.activeField = 'start';
  calRender();
}

function calSave() {
  if (!_calState) return;
  const { start, end, displayId, startId, endId, mode } = _calState;
  const fmtDate = (d) =>
    d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
  const dFmt = (d) =>
    d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';

  if (startId) {
    const el = document.getElementById(startId);
    if (el) el.value = fmtDate(start);
  }
  if (endId) {
    const el = document.getElementById(endId);
    if (el) el.value = fmtDate(end || start);
  }

  if (displayId) {
    const el = document.getElementById(displayId);
    if (el) {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      const val =
        mode === 'range'
          ? start
            ? end
              ? `${dFmt(start)} - ${dFmt(end)}`
              : dFmt(start)
            : ''
          : start
            ? dFmt(start)
            : '';
      if (nativeSetter) nativeSetter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
  }
  closeCalendar();
}

function calRender() {
  if (!_calState) return;
  const { month, year, start, end, hover, mode, preset, activeField, fullRender } = _calState;
  const dropdown = document.getElementById('cal-dropdown');
  if (!dropdown) return;

  const isRange = mode === 'range';
  const previewing = isRange && start && !end && hover;
  const effStart = previewing ? (hover < start ? hover : start) : start;
  const effEnd = previewing ? (hover < start ? start : hover) : end;

  const theme = _calResolveTheme(mode, preset, effStart, effEnd);
  dropdown.dataset.mode = mode;
  dropdown.className = `cal-dropdown cal-open theme-${theme}${_calState.compact ? ' cal-compact' : ''}`;

  // 1. Live animated top badge pill
  let badgeText = 'Chọn ngày';
  let badgeEmpty = true;
  if (isRange) {
    if (effStart && effEnd) {
      const span = Math.round((effEnd.getTime() - effStart.getTime()) / 86400000);
      badgeText = span === 0 ? '1 ngày' : `${span} ngày`;
      badgeEmpty = false;
    } else if (start) {
      badgeText = 'Chọn ngày kết thúc';
      badgeEmpty = false;
    }
  } else if (start) {
    badgeText = _calShortLabel(start);
    badgeEmpty = false;
  }

  const badgeHost = document.getElementById('cal-badge-container');
  if (badgeHost && _calState.lastBadgeText !== badgeText) {
    _calState.lastBadgeText = badgeText;
    badgeHost.innerHTML = `<span class="cal-trip-badge ${badgeEmpty ? 'cal-trip-badge-empty' : 'cal-trip-badge-pop'}">${badgeText}</span>`;
  }

  // 2. Start / End Summary Row with gliding underline indicator
  const inputsHost = document.getElementById('cal-inputs-container');
  if (inputsHost) {
    if (isRange) {
      const indicatorCol = activeField === 'end' || (start && !end) ? 1 : 0;
      inputsHost.className = 'cal-inputs-row cal-inputs-range';
      inputsHost.innerHTML = `
        <button type="button" class="cal-input-box ${indicatorCol === 0 ? 'is-active' : ''}" onclick="calFocusField('start')">
          <span class="cal-input-label">Bắt đầu</span>
          <span class="cal-input-val ${!start ? 'empty' : ''}">${start ? _calShortLabel(start) : 'Chọn ngày'}</span>
        </button>
        <span class="cal-inputs-divider" aria-hidden="true"></span>
        <button type="button" class="cal-input-box ${indicatorCol === 1 ? 'is-active' : ''}" onclick="calFocusField('end')">
          <span class="cal-input-label">Kết thúc</span>
          <span class="cal-input-val ${!end ? 'empty' : ''}">${end ? _calShortLabel(end) : 'Chọn ngày'}</span>
        </button>
        <span class="cal-active-indicator" style="transform: translateX(${indicatorCol === 1 ? 'calc(100% + 11px)' : '0'})" aria-hidden="true"></span>
      `;
    } else {
      inputsHost.className = 'cal-inputs-row cal-inputs-single';
      inputsHost.innerHTML = `
        <div class="cal-input-box is-active">
          <span class="cal-input-label">Ngày chọn</span>
          <span class="cal-input-val ${!start ? 'empty' : ''}">${start ? _calFullLabel(start) : 'Chưa chọn'}</span>
        </div>
        <span class="cal-active-indicator cal-active-indicator-single" aria-hidden="true"></span>
      `;
    }
  }

  // 3. Footer quick preset pills
  const presetsHost = document.getElementById('cal-presets-container');
  if (presetsHost) {
    if (isRange) {
      presetsHost.dataset.cols = '4';
      presetsHost.innerHTML = `
        <button type="button" class="cal-preset ${preset === 'today' ? 'active preset-amber' : ''}" onclick="calPreset('today')">Hôm nay</button>
        <button type="button" class="cal-preset ${preset === '3days' ? 'active preset-emerald' : ''}" onclick="calPreset('3days')">3 ngày</button>
        <button type="button" class="cal-preset ${preset === '1week' ? 'active preset-blue' : ''}" onclick="calPreset('1week')">1 tuần</button>
        <button type="button" class="cal-preset ${preset === '2weeks' ? 'active preset-violet' : ''}" onclick="calPreset('2weeks')">2 tuần</button>
      `;
    } else {
      presetsHost.dataset.cols = '3';
      presetsHost.innerHTML = `
        <button type="button" class="cal-preset ${preset === 'today' ? 'active preset-amber' : ''}" onclick="calPreset('today')">Hôm nay</button>
        <button type="button" class="cal-preset ${preset === 'this_week' ? 'active preset-blue' : ''}" onclick="calPreset('this_week')">Tuần này</button>
        <button type="button" class="cal-preset ${preset === 'this_month' ? 'active preset-violet' : ''}" onclick="calPreset('this_month')">Tháng này</button>
      `;
    }
  }

  // 4. Two-tone Month + Year title (bold Month, muted Year)
  const titleEl = document.getElementById('cal-title');
  if (titleEl) {
    titleEl.innerHTML = `<span class="cal-month-name">${calMonths[month]}</span> <span class="cal-month-year">${year}</span>`;
  }

  // 5. 7-column Day Matrix with continuous row-cap capsules
  const grid = document.getElementById('cal-grid');
  const first = new Date(year, month, 1);
  const startDay = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayT = _calStartOfDay(new Date()).getTime();

  if (fullRender && grid) {
    let html = '';
    for (let i = 0; i < startDay; i++) html += '<span class="cal-day cal-empty" aria-hidden="true"></span>';
    for (let d = 1; d <= daysInMonth; d++) {
      const candidate = new Date(year, month, d);
      const disabled =
        (_calState.minDate && candidate < _calState.minDate) ||
        (_calState.maxDate && candidate > _calState.maxDate);
      html += `<button type="button" id="cal-day-btn-${d}" class="cal-day" onclick="calSelect(${year},${month},${d})" onmouseenter="calHover(${year},${month},${d})" ${disabled ? 'disabled' : ''}><span class="cal-day-num">${d}</span></button>`;
    }
    grid.innerHTML = html;
    _calState.fullRender = false;
  }

  const sT = effStart ? effStart.getTime() : 0;
  const eT = effEnd ? effEnd.getTime() : 0;
  const anchorT = start ? start.getTime() : 0;
  const hoverT = previewing && hover ? hover.getTime() : 0;
  const hasSpan = Boolean(sT && eT && eT > sT);

  for (let d = 1; d <= daysInMonth; d++) {
    const btn = document.getElementById(`cal-day-btn-${d}`);
    if (!btn) continue;
    const dT = new Date(year, month, d).getTime();
    const colIdx = (startDay + d - 1) % 7;
    const isRowStart = colIdx === 0;
    const isRowEnd = colIdx === 6;
    const isToday = dT === todayT;

    const isSelectedStart = isRange ? (previewing ? dT === anchorT : dT === sT) : dT === anchorT;
    const isSelectedEnd = isRange && !previewing && Boolean(eT) && dT === eT;
    const isHoverEnd = previewing && dT === hoverT && dT !== anchorT;
    const isRangeStart = hasSpan && dT === sT;
    const isRangeEnd = hasSpan && dT === eT;
    const isInRange = hasSpan && dT > sT && dT < eT;

    let cls = 'cal-day';
    if (isToday) cls += ' cal-today';
    if (isRowStart) cls += ' cal-row-start';
    if (isRowEnd) cls += ' cal-row-end';
    if (hasSpan) cls += ' cal-has-range';
    if (isSelectedStart || isSelectedEnd) cls += ' cal-selected';
    if (isRangeStart) cls += ' cal-start';
    if (isRangeEnd) cls += ' cal-end';
    if (isInRange) cls += previewing ? ' cal-in-range cal-hover-range' : ' cal-in-range';
    if (isHoverEnd) cls += ' cal-hover-end';

    btn.className = cls;
  }

  positionCalendar();
}

function positionCalendar() {
  if (!_calState) return;
  const dropdown = document.getElementById('cal-dropdown');
  const input = document.getElementById(_calState.displayId);
  if (!dropdown || !input) return;
  const anchor = (input.closest('.tw-calendar-picker') || input).getBoundingClientRect();
  const gap = 8;
  const edge = 12;
  dropdown.style.maxHeight = `${innerHeight - edge * 2}px`;
  const box = dropdown.getBoundingClientRect();
  const below = innerHeight - anchor.bottom - gap - edge;
  const above = anchor.top - gap - edge;
  const openBelow = below >= box.height || below >= above;
  const available = Math.max(60, openBelow ? below : above);
  dropdown.style.maxHeight = `${available}px`;
  const height = Math.min(box.height, available);
  dropdown.style.left = `${Math.max(edge, Math.min(anchor.right - box.width, innerWidth - box.width - edge))}px`;
  dropdown.style.top = `${Math.max(edge, openBelow ? anchor.bottom + gap : anchor.top - gap - height)}px`;
}

window.addEventListener('resize', positionCalendar);
document.addEventListener(
  'scroll',
  (e) => {
    if (_calState && !document.getElementById('cal-dropdown')?.contains(e.target)) {
      positionCalendar();
    }
  },
  true,
);

function calSelect(y, m, d) {
  if (!_calState) return;
  const clicked = new Date(y, m, d);
  if ((_calState.minDate && clicked < _calState.minDate) || (_calState.maxDate && clicked > _calState.maxDate)) {
    return;
  }
  _calState.preset = null;
  let shouldClose = false;
  if (_calState.mode === 'range') {
    if (!_calState.start || (_calState.start && _calState.end && _calState.activeField === 'start')) {
      _calState.start = clicked;
      _calState.end = null;
      _calState.activeField = 'end';
    } else if (_calState.activeField === 'end' || (_calState.start && !_calState.end)) {
      if (clicked < _calState.start) {
        _calState.end = _calState.start;
        _calState.start = clicked;
      } else {
        _calState.end = clicked;
      }
      _calState.activeField = 'start';
      shouldClose = true;
    }
  } else {
    _calState.start = clicked;
    _calState.end = null;
    shouldClose = true;
  }
  calRender();
  if (shouldClose) {
    calSave();
  }
}
