import { describe, expect, it } from 'vitest';
import type { OtherWeek, PlannedSession, Profile } from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { comingBack, hardFits } from './comingBack.ts';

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

describe('a short, hard workout as the first one back (#230)', () => {
  const session = (day: string, over: Partial<PlannedSession> = {}) => ({
    id: day,
    activityTypeId: 'hiit',
    start: `${day}T18:00`,
    status: 'accepted' as const,
    ...over,
  });
  const often = OFTEN.map((l) => ({ ...l, activityTypeId: 'yoga' }));
  const fits = (over: Partial<Parameters<typeof hardFits>[0]> = {}) =>
    hardFits({
      profile: profile(),
      logs: often,
      sessions: [],
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today: TODAY,
      ...over,
    });

  it('fits someone who trained often before, in a usual week', () => {
    expect(fits()).toBe(true);
    expect(fits({ logs: [] })).toBe(false);
    expect(fits({ logs: often.slice(2) })).toBe(false);
    const lighter = [{ week: '2026-11-16', days: [], lighter: true as const }];
    expect(fits({ profile: profile({ otherWeeks: lighter }) })).toBe(false);
    expect(fits({ rules: [] })).toBe(false); // no number without a source
  });

  it('keeps a day between hard sessions', () => {
    expect(fits({ sessions: [session('2026-11-19')] })).toBe(false);
    expect(fits({ sessions: [session('2026-11-20')] })).toBe(true);
    expect(fits({ sessions: [session('2026-11-19', { activityTypeId: 'yoga' })] })).toBe(true);
    expect(fits({ sessions: [session('2026-11-19', { status: 'skipped' })] })).toBe(true);
    const brisk = { activityTypeId: 'mtb', effort: 'brisk' as const };
    expect(fits({ sessions: [session('2026-11-19', brisk)] })).toBe(false);
    // A log knows how hard it was through the session it belongs to.
    const log = { activityTypeId: 'mtb', start: '2026-11-17T18:00', plannedSessionId: '2026-11-17' };
    expect(fits({ logs: [...often, log], sessions: [session('2026-11-17', { ...brisk, status: 'done' })] })).toBe(
      false,
    );
    expect(
      fits({ logs: [...often, log], sessions: [session('2026-11-17', { activityTypeId: 'mtb', status: 'done' })] }),
    ).toBe(true);
  });

  it('stays within the hard sessions of the week', () => {
    expect(fits({ sessions: [session('2026-11-20'), session('2026-11-22')] })).toBe(false);
    expect(fits({ sessions: [session('2026-11-20'), session('2026-11-24')] })).toBe(true); // next week
  });
});
