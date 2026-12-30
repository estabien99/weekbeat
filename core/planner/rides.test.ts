import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, Profile, WeeklyGoal } from '../model/types.ts';
import { MON, act, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { hasRideKinds, inFives } from './rides.ts';

const KM: WeeklyGoal = {
  kind: 'distance',
  target: 50,
  activityTypeIds: ['cycling'],
  usual: { distanceKm: 20, durationMin: 60 },
};
const WINDOWS = ([1, 2, 3, 4, 5, 6, 7] as const).map((d) => weekday(d, '15:00', '20:00'));
const log = (date: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `l-${date}`,
  profileId: 'p-a',
  activityTypeId: 'cycling',
  start: `${date}T18:00`,
  durationMin: 60,
  distanceKm: 20,
  source: 'manual',
  ...over,
});
const LOGS = [log('2026-11-10'), log('2026-11-17')];
const plan = (own: Partial<Profile> = {}, over: Partial<Parameters<typeof input>[0]> = {}): PlannedSession[] =>
  planWeek(
    input({
      profiles: [profile({ hobbies: ['cycling'], goals: [KM], preferredSessionMin: undefined, ...own })],
      programmes: [],
      anchors: [],
      logs: LOGS,
      availability: [{ id: 'a', profileId: 'p-a', windows: WINDOWS, busy: [] }],
      ...over,
    }),
  ).proposals.map((p) => p.session);
const kinds = (xs: PlannedSession[]) => xs.map((s) => s.effort ?? '-').sort();
const km = (xs: PlannedSession[]) => xs.reduce((n, s) => n + (s.distanceKm ?? 0), 0);
const minutes = (xs: PlannedSession[]) => xs.reduce((n, s) => n + s.durationMin, 0);

describe('kinds of rides (#230)', () => {
  it('turns three equal rides into a longer, a brisk and an easy one, with the same kilometres', () => {
    const week = plan();
    expect(kinds(week)).toEqual(['brisk', 'easy', 'long']);
    expect(Math.abs(km(week) - 50)).toBeLessThan(0.5);
    const long = week.find((s) => s.effort === 'long')!;
    expect(long.distanceKm).toBeGreaterThan(20);
    expect(long.why.de).toContain('Lang: heute etwas weiter');
    expect(week.find((s) => s.effort === 'brisk')!.why.de).toContain('4 × 4 Minuten');
  });

  it('never lets the longer one jump beyond the rule', () => {
    for (const s of plan({ goals: [{ ...KM, target: 40 }] })) expect(s.distanceKm).toBeLessThanOrEqual(22);
    const rules = input().rules.filter((r) => r.part !== 'long-session');
    expect(kinds(plan({}, { rules }))).not.toContain('long');
  });

  it('is brisk at most once a week, never for beginners, quiet weeks or a fresh start', () => {
    for (const target of [40, 60, 80, 100, 120])
      expect(kinds(plan({ goals: [{ ...KM, target }] })).filter((k) => k === 'brisk').length).toBeLessThanOrEqual(1);
    expect(kinds(plan({ level: 'beginner' }))).toEqual(['easy', 'easy', 'long']);
    expect(kinds(plan({ otherWeeks: [{ week: MON, lighter: true, days: [] }] }))).not.toContain('brisk');
    expect(kinds(plan({}, { logs: [] }))).not.toContain('brisk');
    expect(kinds(plan({}, { logs: [log('2026-10-10')] }))).not.toContain('brisk');
    const rules = input().rules.filter((r) => r.part !== 'hard-sessions');
    expect(kinds(plan({}, { rules }))).not.toContain('brisk');
  });

  it('with two rides is brisk only every other week', () => {
    const two = { goals: [{ ...KM, target: 40 }] };
    const next = plan(two, { weekStart: '2026-11-30' });
    expect([kinds(plan(two)), kinds(next)].filter((k) => k.includes('brisk'))).toHaveLength(1);
  });

  it('keeps brisk rides away from other hard days, and out of a week that has two of them', () => {
    const match = (date: string): PlannedSession => ({
      id: `m-${date}`,
      profileId: 'p-a',
      activityTypeId: 'handball',
      start: `${date}T18:00`,
      durationMin: 90,
      why: { de: '', en: '' },
      status: 'accepted',
    });
    const one = plan({}, { anchors: [match('2026-11-25')] });
    for (const s of one.filter((x) => x.effort === 'brisk'))
      expect(['2026-11-24', '2026-11-26']).not.toContain(s.start.slice(0, 10));
    expect(kinds(plan({}, { anchors: [match('2026-11-24'), match('2026-11-28')] }))).not.toContain('brisk');
  });

  describe('looks at the day before and the day after the week (#284)', () => {
    const at = (date: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
      id: `x-${date}`,
      profileId: 'p-a',
      activityTypeId: 'handball',
      start: `${date}T18:00`,
      durationMin: 90,
      why: { de: '', en: '' },
      status: 'accepted',
      ...over,
    });
    const ride = { activityTypeId: 'cycling', effort: 'brisk', durationMin: 60 } as const;
    // One day at the edge of the week has room for a brisk ride, but not for the long one.
    const edge = (day: 1 | 7) => {
      const days = day === 1 ? ([3, 5] as const) : ([4, 5] as const);
      const windows = [weekday(day, '17:00', '18:10'), ...days.map((d) => weekday(d, '15:00', '20:00'))];
      return [{ id: 'a', profileId: 'p-a', windows, busy: [] }];
    };
    const briskDay = (day: 1 | 7, over: Partial<Parameters<typeof input>[0]> = {}) => {
      const week = plan({}, { availability: edge(day), ...over });
      expect(week).toHaveLength(3);
      return week.find((s) => s.effort === 'brisk')?.start.slice(0, 10);
    };
    const [SUN_BEFORE, MONDAY, SUNDAY, MON_AFTER] = ['2026-11-22', '2026-11-23', '2026-11-29', '2026-11-30'];

    it('plans no brisk Monday after a hard Sunday', () => {
      expect(briskDay(1)).toBe(MONDAY);
      const handball = log(SUN_BEFORE, { activityTypeId: 'handball', distanceKm: undefined });
      expect(briskDay(1, { logs: [...LOGS, handball] })).not.toBe(MONDAY);
      expect(briskDay(1, { anchors: [at(SUN_BEFORE)] })).not.toBe(MONDAY);
      // Only the planned session knows that the logged ride was a brisk one.
      const done = at(SUN_BEFORE, { ...ride, status: 'done' });
      const logs = [...LOGS, log(SUN_BEFORE, { plannedSessionId: done.id })];
      expect(briskDay(1, { anchors: [done], logs })).not.toBe(MONDAY);
    });

    it('plans no brisk Sunday before a hard Monday', () => {
      expect(briskDay(7)).toBe(SUNDAY);
      expect(briskDay(7, { anchors: [at(MON_AFTER)] })).not.toBe(SUNDAY);
      expect(briskDay(7, { anchors: [at(MON_AFTER, ride)] })).not.toBe(SUNDAY);
    });

    it('is not held back by easy, cancelled, more distant or other people’s sessions', () => {
      expect(briskDay(1, { anchors: [at(SUN_BEFORE, { ...ride, effort: 'easy' })] })).toBe(MONDAY);
      expect(briskDay(1, { anchors: [at(SUN_BEFORE, { status: 'skipped' })] })).toBe(MONDAY);
      expect(briskDay(1, { anchors: [at('2026-11-21')] })).toBe(MONDAY);
      expect(briskDay(1, { anchors: [at(SUN_BEFORE, { profileId: 'p-b' })] })).toBe(MONDAY);
      expect(briskDay(7, { anchors: [at('2026-12-01')] })).toBe(SUNDAY);
    });

    it('counts the hard sessions of this week only toward the maximum', () => {
      // Two hard sessions around the week and one inside: still one below the maximum of two.
      const around = [at(SUN_BEFORE), at(MON_AFTER)];
      expect(kinds(plan({}, { anchors: around }))).toContain('brisk');
      expect(kinds(plan({}, { anchors: [...around, at('2026-11-24')] }))).toContain('brisk');
    });
  });

  it('leaves alone what the person decided', () => {
    expect(new Set(kinds(plan({}, { starting: true })))).toEqual(new Set(['-']));
    const own = plan({ goals: [{ kind: 'sessions', target: 3 }], preferredSessionMin: 45 });
    expect(own.every((s) => s.durationMin === 45)).toBe(true);
    // One ride is just a ride.
    expect(kinds(plan({ goals: [{ ...KM, target: 20 }] }))).toEqual(['-']);
  });

  it('shares minutes without adding any, and fits a longer ride only where there is room', () => {
    const goals: WeeklyGoal[] = [{ kind: 'sessions', target: 3, activityTypeIds: ['mtb'] }];
    const own = { goals, hobbies: ['mtb'], lights: true } as Partial<Profile>;
    const plain = plan(own, { logs: [], starting: true });
    const week = plan(own, { logs: [] });
    expect(minutes(week)).toBe(minutes(plain));
    const usual = plan({}).find((s) => s.effort === 'easy')!;
    expect(usual.durationMin).toBeLessThan(60);
    const tight = ([1, 3, 5] as const).map((d) => weekday(d, '17:00', '17:50'));
    const small = plan({}, { availability: [{ id: 'a', profileId: 'p-a', windows: tight, busy: [] }] });
    for (const s of small) expect(s.durationMin).toBeLessThanOrEqual(50);
  });

  it('plans the rest of a week around the kinds it already has', () => {
    const [first] = plan().filter((s) => s.effort === 'long');
    const rest = plan({}, { anchors: [{ ...first!, status: 'accepted' }] });
    expect(kinds(rest)).not.toContain('long');
    expect(kinds(rest)).toContain('easy');
  });

  it('knows which activities have kinds, and shares minutes in fives', () => {
    expect(['cycling', 'mtb', 'cycling-easy', 'yoga'].map((id) => hasRideKinds(act(id)))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(hasRideKinds(undefined)).toBe(false);
    expect(inFives(95, 2)).toEqual([45, 50]);
    expect(inFives(47, 1)).toEqual([47]);
  });
});
