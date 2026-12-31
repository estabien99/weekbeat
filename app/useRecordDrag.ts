import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

/** A finger rests this long before it lifts a record, so a swipe over the crate still scrolls the page. */
const HOLD_MS = 280;
/** A finger that moves this far before that scrolls; a mouse that does lifts the record at once. */
const SLACK_PX = 8;
/** Near the upper or lower edge the page moves along, until the stage is in view. */
const EDGE_PX = 90;
const SCROLL_PX = 9;
/** That is for a frame of this length; a slow phone draws fewer and must not take longer to get there. */
const FRAME_MS = 1000 / 60;
/** Never more than this at once, so nothing jumps past. */
const MOST_FRAMES = 4;
/** The way from a lower shelf is long: after each of these it goes once as fast again, up to three times. */
const FASTER_MS = 1000;
const FASTEST = 3;

/** What a held pointer means by now. Exported for its test. */
export function gesture(touch: boolean, moved: number, heldMs: number): 'wait' | 'lift' | 'leave' {
  if (touch) return heldMs >= HOLD_MS ? 'lift' : moved > SLACK_PX ? 'leave' : 'wait';
  return moved > SLACK_PX ? 'lift' : 'wait';
}

interface Drag<T> {
  item: T;
  /** The pointer is over the target. */
  over: boolean;
}

/**
 * Pulls an item out by hand and drops it on `target`. A tap stays a tap, so nothing depends on dragging (WCAG 2.2,
 * 2.5.7); Escape or letting go elsewhere puts it back.
 */
export function useRecordDrag<T>(target: string, onDrop: (item: T) => void) {
  const [drag, setDrag] = useState<Drag<T>>();
  /** Follows the pointer. */
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const stop = useRef<() => void>(undefined);
  const held = useRef(false);
  /** The click that ends a drag is not a tap on the record. */
  const swallow = useRef(false);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });
  useEffect(() => () => stop.current?.(), []);

  /**
   * Goes on the element around the items. Once lifted, the finger moves the record and not the page, and a long press
   * opens no menu. It listens from the start: a browser may ignore a listener added while a finger is already down.
   */
  const area = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const hold = (e: Event) => {
      if (held.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', hold, { passive: false });
    el.addEventListener('contextmenu', hold);
    return () => {
      el.removeEventListener('touchmove', hold);
      el.removeEventListener('contextmenu', hold);
    };
  }, []);

  const place = useCallback(() => {
    const { x, y } = at.current;
    if (ghost.current) ghost.current.style.transform = `translate(${x}px, ${y}px)`;
  }, []);
  // The first position, as soon as it is drawn.
  useEffect(() => {
    if (drag) place();
  }, [drag, place]);

  const onPointerDown = (e: PointerEvent, item: T) => {
    stop.current?.();
    swallow.current = false;
    if (e.button !== 0 || !e.isPrimary) return;
    const touch = e.pointerType !== 'mouse';
    const from = { x: e.clientX, y: e.clientY };
    const since = performance.now();
    at.current = from;
    let lifted = false;
    let frame = 0;
    const isOver = () => {
      const box = document.querySelector(target)?.getBoundingClientRect();
      const { x, y } = at.current;
      return !!box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    };
    const show = () => {
      const over = isOver();
      setDrag((d) => (d && d.over === over ? d : { item, over }));
      place();
    };
    let last = 0;
    /** Since when the finger is at the edge. */
    let edge = 0;
    const scroll = (now: number) => {
      const { y } = at.current;
      const way = y < EDGE_PX ? -1 : y > window.innerHeight - EDGE_PX ? 1 : 0;
      edge = way ? edge || now : 0;
      const frames = last ? Math.min(MOST_FRAMES, (now - last) / FRAME_MS) : 1;
      const by = way * SCROLL_PX * frames * Math.min(FASTEST, 1 + (now - edge) / FASTER_MS);
      last = now;
      if (by) {
        window.scrollBy({ top: by, behavior: 'instant' });
        show();
      }
      frame = requestAnimationFrame(scroll);
    };
    const check = () => {
      const { x, y } = at.current;
      const says = gesture(touch, Math.hypot(x - from.x, y - from.y), performance.now() - since);
      if (says === 'leave') end();
      if (says !== 'lift') return;
      lifted = true;
      held.current = true;
      swallow.current = true;
      show();
      frame = requestAnimationFrame(scroll);
    };
    const move = (p: globalThis.PointerEvent) => {
      if (p.pointerId !== e.pointerId) return;
      at.current = { x: p.clientX, y: p.clientY };
      if (lifted) show();
      else check();
    };
    const up = (p: globalThis.PointerEvent) => {
      if (p.pointerId !== e.pointerId) return;
      const done = lifted && isOver();
      end();
      if (done) drop.current(item);
    };
    const key = (k: KeyboardEvent) => k.key === 'Escape' && end();
    const timer = touch ? setTimeout(check, HOLD_MS + 10) : undefined;
    const end = () => {
      held.current = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', key);
      stop.current = undefined;
      setDrag(undefined);
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', key);
  };
  /** Whether a click is a real tap; one from the keyboard always is. */
  const isTap = (e: MouseEvent) => {
    const own = e.detail === 0 || !swallow.current;
    swallow.current = false;
    return own;
  };
  return { drag, ghost, area, onPointerDown, isTap };
}
