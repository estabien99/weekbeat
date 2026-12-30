import { describe, expect, it } from 'vitest';
import type { LoggedActivity } from '../model/types.ts';
import { ownLength } from './candidates.ts';
import { input, profile, saturdayMtb, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';

// Auto length (issue #64): no length of the person's own, no programme, WHO adult minimum of 150 min.
const auto = (over: Parameters<typeof profile>[0] = {}) => profile({ preferredSessionMin: undefined, ...over });
const lengths = (p: ReturnType<typeof planWeek>) =>
  p.proposals.map((x) => `${x.session.activityTypeId}:${x.session.durationMin}`);

const log = (id: string, start: string, durationMin: number, activityTypeId = 'mtb'): LoggedActivity => ({
  id,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin,
  source: 'manual',
});

describe('auto session length', () => {
  it('splits the WHO weekly minimum over the sessions goal in an empty week', () => {
    const plan = planWeek(input({ programmes: [], anchors: [], profiles: [auto()] }));
    expect(plan.proposals).toHaveLength(3);
    // Shared out over a longer ride and shorter ones, not a minute more in total.
    expect(plan.proposals.map((p) => p.session.durationMin).sort()).toEqual([45, 50, 55]);
  });

  it('shares only the minutes still open: a long ride makes the other sessions shorter', () => {
    // Saturday MTB (120 min) is fixed: 30 of 150 min are left for 2 sessions.
    const plan = planWeek(input({ programmes: [], profiles: [auto()] }));
    expect(plan.proposals).toHaveLength(2);
    expect(plan.proposals.every((p) => p.session.durationMin === 15)).toBe(true);
  });

  it('uses the person’s own minutes goal instead of the WHO minimum', () => {
    const goals = [
      { kind: 'sessions' as const, target: 3 },
      { kind: 'minutes' as const, target: 90 },
    ];
    const plan = planWeek(input({ programmes: [], anchors: [], profiles: [auto({ goals })] }));
    expect(plan.proposals.map((p) => p.session.durationMin)).toEqual([30, 30, 30]);
  });

  it('keeps the session goal’s share once the minutes are reached', () => {
    const long = { ...saturdayMtb, start: '2026-11-23T18:00', durationMin: 200 };
    const plan = planWeek(input({ programmes: [], anchors: [long], profiles: [auto()] }));
    expect(plan.proposals.every((p) => p.session.durationMin === 50)).toBe(true);
  });

  it('lets an activity the person has logged keep its own length (median of their logs)', () => {
    const logs = [
      log('l1', '2026-11-07T09:00', 90),
      log('l2', '2026-11-14T09:00', 150),
      log('l3', '2026-11-21T09:00', 120),
    ];
    const plan = planWeek(input({ programmes: [], anchors: [], logs, profiles: [auto()] }));
    // MTB keeps the person's 120 min; the other shares the open minutes (150 ÷ 3), whatever is picked first.
    // Saturday is their ride day, so it gets the longer of the two; together they stay twice 120.
    expect(lengths(plan)).toEqual(['bodyweight-circuit:50', 'mtb:85', 'mtb:155']);
  });

  it('is never longer than the longest free stretch of the week', () => {
    const windows = ([1, 2, 3, 4, 5] as const).map((d) => weekday(d, '18:00', '18:40'));
    const plan = planWeek(
      input({
        programmes: [],
        anchors: [],
        availability: [{ id: 'av-a', profileId: 'p-a', windows, busy: [] }],
        profiles: [auto()],
      }),
    );
    expect(plan.proposals.length).toBeGreaterThan(0);
    expect(plan.proposals.every((p) => p.session.durationMin <= 40)).toBe(true);
  });

  it('leaves the person’s own length as it is', () => {
    const plan = planWeek(input({ programmes: [], profiles: [profile({ preferredSessionMin: 45 })] }));
    expect(lengths(plan).every((l) => l.endsWith(':45'))).toBe(true);
  });
});

describe('a start for somebody new to exercise (#288)', () => {
  const newcomer = (over: Parameters<typeof profile>[0] = {}) =>
    auto({ level: 'beginner', goals: [{ kind: 'sessions', target: 2 }], ...over });
  const mins = (logs: LoggedActivity[], p = newcomer()) =>
    planWeek(input({ programmes: [], anchors: [], logs, profiles: [p] })).proposals.map((x) => x.session.durationMin);
  // 23.11.2026 is the Monday of the week; the others are the weeks before.
  const weeks = (min: number, ...mondays: string[]) =>
    mondays.flatMap((d, i) => [
      log(`a${i}`, `${d}T18:00`, min, 'yoga'),
      log(`b${i}`, `${d.slice(0, 8)}${String(Number(d.slice(8)) + 2).padStart(2, '0')}T18:00`, min, 'yoga'),
    ]);

  it('begins with 60 minutes a week, not with the whole weekly minimum', () => {
    expect(mins([])).toEqual([30, 30]);
    expect(mins([], newcomer({ level: 'intermediate' }))).toEqual([75, 75]);
  });

  it('then goes a little beyond what the person really did, up to the minimum', () => {
    expect(mins(weeks(30, '2026-11-16')).every((m) => m === 35)).toBe(true);
    expect(mins(weeks(40, '2026-11-09', '2026-11-16')).every((m) => m === 45)).toBe(true);
    expect(Math.max(...mins(weeks(73, '2026-11-09', '2026-11-16')))).toBe(75);
  });

  it('never asks for more than a step above their own length, and a week off changes nothing', () => {
    expect(Math.max(...mins(weeks(15, '2026-11-16')).slice(0, 2))).toBeLessThanOrEqual(30);
    expect(mins(weeks(30, '2026-11-02'))).toEqual(mins(weeks(30, '2026-11-16')));
  });

  it('gets there over weeks to months when everything is done, never by more than a step', () => {
    const p = newcomer({ goals: [{ kind: 'sessions', target: 3 }] });
    const logs: LoggedActivity[] = [];
    const totals: number[] = [];
    // The logs of each week move back by one week, so the planned week stays the same.
    for (let w = 0; w < 14; w++) {
      const lengths = mins(logs, p);
      totals.push(lengths.reduce((a, b) => a + b, 0));
      for (const l of logs) {
        const d = new Date(`${l.start.slice(0, 10)}T12:00Z`);
        d.setUTCDate(d.getUTCDate() - 7);
        l.start = d.toISOString().slice(0, 10) + l.start.slice(10);
      }
      lengths.forEach((min, i) => logs.push(log(`${w}-${i}`, `2026-11-${16 + 2 * i}T18:00`, min, 'yoga')));
    }
    expect(totals[0]).toBe(60);
    expect(totals.every((m, i) => i === 0 || m - totals[i - 1]! <= 15)).toBe(true);
    const there = totals.findIndex((m) => m >= 145);
    expect(there).toBeGreaterThanOrEqual(6);
    expect(there).toBeLessThanOrEqual(13);
    expect(Math.max(...totals)).toBeLessThanOrEqual(152);
  });

  it('keeps one session a week as long as one of two, and lets it grow as well', () => {
    const one = { goals: [{ kind: 'sessions' as const, target: 1 }] };
    expect(mins([], newcomer({ ...one, level: 'intermediate' }))).toEqual([75]);
    expect(mins([], newcomer(one))).toEqual([30]);
    const done = (min: number) => mins([log('a', '2026-11-16T18:00', min, 'yoga')], newcomer(one));
    expect(done(30)).toEqual([35]);
    expect(done(75)).toEqual([75]);
  });

  it('leaves an own length and an own minutes goal alone', () => {
    expect(mins([], newcomer({ preferredSessionMin: 50 }))).toEqual([50, 50]);
    const goals = [
      { kind: 'sessions' as const, target: 2 },
      { kind: 'minutes' as const, target: 120 },
    ];
    expect(mins([], newcomer({ goals }))).toEqual([60, 60]);
  });
});

describe('ownLength', () => {
  it('takes the median of the person’s own, unmerged logs of the activity', () => {
    const logs = [
      log('a', '2026-11-01T09:00', 60),
      log('b', '2026-11-08T09:00', 100),
      log('c', '2026-11-08T10:00', 500, 'jogging'),
      { ...log('d', '2026-11-08T11:00', 400), mergedIntoId: 'b' },
      { ...log('e', '2026-11-08T12:00', 400), profileId: 'p-b' },
    ];
    expect(ownLength('p-a', 'mtb', logs)).toBe(80);
    expect(ownLength('p-a', 'mtb', logs.slice(0, 1))).toBe(60);
    expect(ownLength('p-a', 'hiking', logs)).toBeUndefined();
  });
});
