import { useSyncExternalStore } from 'react';
import { DEFAULT_LOOK, isLook, shownLook, type Look, type Theme } from '../core/index.ts';

/**
 * The look on screen: `data-theme` and `data-colour` on the root element pick the tokens in app/looks.css. The last one
 * is remembered on the device, so the app opens in it before the profile is read.
 */
const KEY = 'weekbeat.look';
const root = document.documentElement;
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const contrast = window.matchMedia('(prefers-contrast: more)');
const listeners = new Set<() => void>();
let current: Look = DEFAULT_LOOK;

function show(): void {
  const { theme, colour } = shownLook(current, { dark: dark.matches, contrast: contrast.matches });
  root.dataset.theme = theme;
  root.dataset.colour = colour;
  // The browser's bar takes the colour of the page.
  const bar = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar);
  for (const l of listeners) l();
}

export function applyLook(look: Look = DEFAULT_LOOK): void {
  current = isLook(look) ? look : DEFAULT_LOOK;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* only a convenience of this device */
  }
  show();
}

/** Before the first render. */
export function startLook(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Look | null;
    if (saved && isLook(saved)) current = saved;
  } catch {
    /* the default look */
  }
  dark.addEventListener('change', show);
  contrast.addEventListener('change', show);
  show();
}

/** The theme on screen, for the few places that are built differently and not only styled. */
export const useTheme = (): Theme =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (root.dataset.theme as Theme | undefined) ?? DEFAULT_LOOK.theme,
  );
