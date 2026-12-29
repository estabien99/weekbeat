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
    expect(lengths(plan)).toEqual(['mtb:120', 'bodyweight-circuit:50', 'mtb:120']);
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
