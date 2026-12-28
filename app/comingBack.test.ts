import { describe, expect, it } from 'vitest';
import type { OtherWeek, Profile } from '../core/index.ts';
import { comingBack } from './comingBack.ts';

const TODAY = '2026-11-18'; // Wednesday
const profile = (over: Partial<Profile> = {}): Profile => ({
  id: 'p',
  householdId: 'h',
  name: 'A',
  lang: 'de',
  level: 'beginner',
  goals: [{ kind: 'sessions', target: 3 }],
  hobbies: ['yoga'],
  limitations: [],
  pauses: [],
  game: { enabled: true },
  ...over,
});
const on = (...days: string[]) => days.map((d) => ({ profileId: 'p', start: `${d}T18:00` }));
const OFTEN = on('2026-10-26', '2026-10-30', '2026-11-02', '2026-11-06', '2026-11-10');
const awayWeek = (week: string, ...days: (1 | 2 | 3 | 4 | 5 | 6 | 7)[]): OtherWeek => ({
  week,
  days: days.map((day) => ({ day, away: true as const, windows: [] })),
});

describe('coming back after a trip (#230)', () => {
  it('sees a quiet week of someone who trains often', () => {
    expect(comingBack(profile(), OFTEN, TODAY)).toBe('gap:2026-11-10');
    expect(comingBack(profile(), OFTEN, '2026-11-16')).toBeUndefined();
    // Once a week is that person's rhythm, not a gap.
    expect(comingBack(profile(), on('2026-10-26', '2026-11-02', '2026-11-09'), TODAY)).toBeUndefined();
    expect(comingBack(profile(), [], TODAY)).toBeUndefined();
  });

  it('sees the end of a trip that was entered, also across the week change', () => {
    const otherWeeks = [awayWeek('2026-11-09', 6, 7), awayWeek('2026-11-16', 1, 2)];
    const logs = on('2026-11-12', '2026-11-13');
    expect(comingBack(profile({ otherWeeks }), logs, TODAY)).toBe('trip:2026-11-17');
    expect(comingBack(profile({ otherWeeks }), logs, '2026-11-17')).toBeUndefined(); // still away
    expect(comingBack(profile({ otherWeeks }), [...logs, ...on(TODAY)], TODAY)).toBeUndefined(); // trained since
    expect(comingBack(profile({ otherWeeks: [awayWeek('2026-11-16', 1, 2)] }), logs, TODAY)).toBeUndefined(); // short
  });

  it('leaves pauses alone, and a long break to the gentle restart', () => {
    expect(comingBack(profile({ pausedUntil: '2026-11-20' }), OFTEN, TODAY)).toBeUndefined();
    expect(comingBack(profile(), OFTEN, '2026-11-25')).toBeUndefined();
  });
});
