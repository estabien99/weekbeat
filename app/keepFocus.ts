import { useEffect } from 'react';

/** Long enough for a tap to be saved and the page to be drawn again. */
const WAIT_MS = [80, 300, 900];

/**
 * Where to go on when the button or link that was used is gone (#288): the heading of its section if that is still there,
 * else the heading of the page. Without it a keyboard or a screen reader starts again at the top of the document.
 */
export function placeAfter(sections: readonly Element[], main: Element): HTMLElement | null {
  for (const s of sections) {
    const h = s.isConnected && main.contains(s) ? s.querySelector<HTMLElement>('h2, h3, h4') : null;
    if (h && s !== main) return h;
  }
  return main.querySelector<HTMLElement>('h2');
}

export const isLost = (doc: Document): boolean => !doc.activeElement || doc.activeElement === doc.body;

/** Watches the taps on a page and helps only when the focus was lost; places that move it themselves come first. */
export function useKeepFocus(): void {
  useEffect(() => {
    let timers: number[] = [];
    const onClick = (e: MouseEvent) => {
      const used = e.target instanceof Element ? e.target.closest('main a, main button') : null;
      const main = used?.closest('main');
      if (!used || !main) return;
      const sections: Element[] = [];
      for (
        let at = used.closest('section, article, li');
        at;
        at = at.parentElement?.closest('section, article') ?? null
      )
        sections.push(at);
      timers.forEach((id) => clearTimeout(id));
      timers = WAIT_MS.map((ms) =>
        window.setTimeout(() => {
          if (used.isConnected || !isLost(document)) return;
          const place = placeAfter(sections, main);
          if (!place) return;
          if (!place.hasAttribute('tabindex')) place.tabIndex = -1;
          place.focus({ preventScroll: true });
        }, ms),
      );
    };
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      timers.forEach((id) => clearTimeout(id));
    };
  }, []);
}
