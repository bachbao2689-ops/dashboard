import {useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type RefObject} from 'react';
import {createPortal} from 'react-dom';

type Props = ComponentPropsWithoutRef<'div'> & {
  anchorRef: RefObject<HTMLDivElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  align?: 'left' | 'right';
  onClose: () => void;
};

function computeInitialPosition(anchor: HTMLElement | null | undefined, align: 'left' | 'right') {
  if (!anchor || typeof window === 'undefined') {
    return {left: 12, top: 12, maxHeight: 400, upwards: false, ready: false};
  }
  const rect = anchor.getBoundingClientRect();
  const estimatedWidth = 220;
  const left = Math.max(
    12,
    Math.min(
      window.innerWidth - estimatedWidth - 12,
      align === 'right' ? rect.right - estimatedWidth : rect.left
    )
  );
  const below = window.innerHeight - rect.bottom - 20;
  const above = rect.top - 20;
  const upwards = below < 260 && above > below;
  const maxHeight = Math.max(120, upwards ? above : below);
  const top = Math.max(12, upwards ? rect.top - Math.min(320, maxHeight) - 8 : rect.bottom + 8);
  return {left, top, maxHeight, upwards, ready: false};
}

/** Portal keeps compact toolbar menus outside clipped cards and viewport edges without flying from (12, 12). */
export function FilterPopover({anchorRef, panelRef, align = 'left', onClose, children, style, ...props}: Props) {
  const [position, setPosition] = useState(() => computeInitialPosition(anchorRef.current, align));
  const frame = useRef(0);

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current, panel = panelRef.current;
      if (!anchor || !panel) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(panel.offsetWidth || 220, window.innerWidth - 24);
      const below = window.innerHeight - rect.bottom - 20;
      const above = rect.top - 20;
      const naturalHeight = Math.max(panel.offsetHeight, panel.scrollHeight);
      const upwards = below < Math.min(naturalHeight, 280) && above > below;
      const maxHeight = Math.max(120, upwards ? above : below);
      const height = Math.min(naturalHeight, maxHeight);
      setPosition({
        left: Math.max(12, Math.min(window.innerWidth - width - 12, align === 'right' ? rect.right - width : rect.left)),
        top: Math.max(12, upwards ? rect.top - height - 8 : rect.bottom + 8),
        maxHeight,
        upwards,
        ready: true,
      });
    };
    const update = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(place);
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' && panelRef.current
      ? new ResizeObserver(() => {
          cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(place);
        })
      : null;
    if (ro && panelRef.current) ro.observe(panelRef.current);
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, {capture: true, passive: true});
    return () => {
      ro?.disconnect();
      cancelAnimationFrame(frame.current);
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [anchorRef, panelRef, align]);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus();
  }, [panelRef]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
      anchorRef.current?.querySelector('button')?.focus();
    };
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [onClose, anchorRef, panelRef]);

  const transformOrigin = position.upwards
    ? align === 'right' ? 'bottom right' : 'bottom left'
    : align === 'right' ? 'top right' : 'top left';

  const {className = '', ...restProps} = props;

  return createPortal(
    <div
      {...restProps}
      className={`dropdown-liquid-glass ${/\brounded(?:-|\b)/.test(className) ? '' : 'rounded-[12px] '}${className}`}
      data-filter-popover="true"
      ref={panelRef}
      style={{
        ...style,
        position: 'fixed',
        left: position.left,
        right: 'auto',
        top: position.top,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: position.maxHeight,
        overflowY: 'auto',
        marginTop: 0,
        zIndex: 10010,
        transformOrigin,
        transitionProperty: 'opacity, transform',
        visibility: position.ready ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body
  );
}
