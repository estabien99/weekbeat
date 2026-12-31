import { describe, expect, it } from 'vitest';
import { LOOKS, THEMES, type Theme } from '../core/index.ts';
import css from './looks.css?raw';

const tokens = (theme: string, colour: string) => {
  const block = css.split(`[data-theme='${theme}'][data-colour='${colour}'] {`)[1]?.split('}')[0] ?? '';
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
};
const light = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Text on its ground; 4.5:1, in the high-contrast colours 7:1. */
const TEXT = [
  ...['bg', 'surface', 'surface-2', 'accent-soft'].map((on) => ['text', on]),
  ...['bg', 'surface', 'surface-2'].flatMap((on) => [
    ['muted', on],
    ['accent-text', on],
    ['error', on],
  ]),
  ['on-accent', 'accent'],
  ['on-warm', 'warm'],
  ['warm-text', 'warm-soft'],
  ['hero-text', 'hero-bg'],
  ['hero-text', 'hero-chip'],
  ['hero-muted', 'hero-bg'],
  ['hero-muted', 'hero-chip'],
  ['hero-error', 'hero-bg'],
  ['on-error', 'error'],
  ['nav-text', 'nav-bg'],
] as const;
/** Pairs that only one look has. */
const OWN: Record<Theme, readonly (readonly string[])[]> = {
  drum: [
    ['lcd-ink', 'lcd'],
    ['on-today', 'pad-today'],
    ['on-plan', 'pad-plan'],
  ],
  poster: [
    ['on-hot', 'hot'],
    ['on-nav', 'nav-on'],
  ],
  mixtape: [
    ['on-hot', 'hot'],
    ['on-nav', 'nav-on'],
    ['pen', 'surface'],
    ['pen', 'accent-soft'],
    ['muted', 'accent-soft'],
  ],
};
/** What shows a control or its state; 3:1. */
const PARTS = [
  ['field-line', 'bg'],
  ['field-line', 'surface'],
  ['focus', 'bg'],
  ['mark', 'bg'],
  ['mark', 'surface'],
  // On the dark stage: the next place and what plays (#359).
  ['warm', 'track-disc'],
] as const;

describe('the colours of every look', () => {
  it.each(THEMES.flatMap((theme) => LOOKS[theme].map((colour) => [theme, colour] as const)))(
    '%s, %s: text and controls stand out',
    (theme, colour) => {
      const c = tokens(theme, colour);
      const weak = (pairs: readonly (readonly string[])[], min: number) =>
        pairs
          .map(([a, b]) => ({ pair: `${a} on ${b}`, ratio: contrast(c[a!]!, c[b!]!) }))
          .filter((x) => !(x.ratio >= min))
          .map((x) => `${x.pair}: ${x.ratio.toFixed(1)}`);
      expect(weak([...TEXT, ...OWN[theme]], colour === 'contrast' ? 7 : 4.5)).toEqual([]);
      expect(weak(PARTS, 3)).toEqual([]);
    },
  );
});
