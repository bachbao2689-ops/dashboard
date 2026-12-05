const SELECTOR = '.crop-blur-edge, .truncate, .grid-flow-col.overflow-hidden, .line-clamp-1, .sb-work-acc-name';
const V_SELECTOR = '.overflow-y-auto, .dashboard-scroll-surface, .sb-work-scroll';
const SKIP_TAGS = new Set([
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'CANVAS', 'IMG',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
]);

let rafId = 0;
let sheenRafId = 0;
let lastSheenAngle = -1;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function toggleClassIfChanged(el: HTMLElement, cls: string, next: boolean) {
  if (el.classList.contains(cls) !== next) {
    if (next) el.classList.add(cls);
    else el.classList.remove(cls);
  }
}

function updateSingleScrollEl(el: HTMLElement) {
  if (
    SKIP_TAGS.has(el.tagName) ||
    el.closest('.recharts-wrapper, .no-scroll-fade') ||
    el.clientHeight <= 40
  ) {
    toggleClassIfChanged(el, 'is-scroll-cropped-top', false);
    toggleClassIfChanged(el, 'is-scroll-cropped-bottom', false);
    return;
  }
  const hasTopCrop = el.scrollTop > 4;
  const hasBottomCrop =
    el.scrollHeight > el.clientHeight + 4 &&
    el.scrollTop + el.clientHeight < el.scrollHeight - 4;
  toggleClassIfChanged(el, 'is-scroll-cropped-top', hasTopCrop);
  toggleClassIfChanged(el, 'is-scroll-cropped-bottom', hasBottomCrop);
}

function updateAll() {
  rafId = 0;
  if (typeof document === 'undefined') return;

  const hNodes = document.querySelectorAll<HTMLElement>(SELECTOR);
  hNodes.forEach((el) => {
    if (SKIP_TAGS.has(el.tagName) || el.closest('.recharts-wrapper, .no-crop-blur')) {
      toggleClassIfChanged(el, 'is-edge-cropped', false);
      return;
    }
    const clientW = el.clientWidth;
    if (clientW <= 0) {
      toggleClassIfChanged(el, 'is-edge-cropped', false);
      return;
    }
    const isCropped = el.scrollWidth > clientW + 8;
    toggleClassIfChanged(el, 'is-edge-cropped', isCropped);
  });

  const vNodes = document.querySelectorAll<HTMLElement>(V_SELECTOR);
  vNodes.forEach(updateSingleScrollEl);
}

function scheduleUpdate() {
  if (typeof window === 'undefined') return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    if (!rafId) {
      rafId = window.requestAnimationFrame(updateAll);
    }
  }, 160);
}

function handleScroll(e: Event) {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches(V_SELECTOR)) {
    updateSingleScrollEl(target);
  }
  if (
    target.id === 'main-scroll-container' &&
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-lg-mode') !== 'smooth' &&
    !sheenRafId
  ) {
    const scrollTop = target.scrollTop;
    sheenRafId = window.requestAnimationFrame(() => {
      sheenRafId = 0;
      const angle = Math.round(135 + Math.min(1, Math.max(0, scrollTop) / 600) * 23);
      if (angle !== lastSheenAngle) {
        lastSheenAngle = angle;
        document.documentElement.style.setProperty('--lg-sheen-angle', `${angle}deg`);
      }
    });
  }
}

export function initEdgeCropBlur(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let mutationObserver: MutationObserver | null = null;
  let resizeObserver: ResizeObserver | null = null;

  const start = () => {
    rafId = window.requestAnimationFrame(updateAll);

    if (typeof MutationObserver !== 'undefined' && document.body) {
      mutationObserver = new MutationObserver(() => {
        scheduleUpdate();
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver(() => {
        scheduleUpdate();
      });
      resizeObserver.observe(document.body);
    }

    document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      void document.fonts.ready.then(() => scheduleUpdate());
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    mutationObserver?.disconnect();
    resizeObserver?.disconnect();
    document.removeEventListener('scroll', handleScroll, { capture: true });
    window.removeEventListener('resize', scheduleUpdate);
  };
}
