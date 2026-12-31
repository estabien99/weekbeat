import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { CollectInput } from '../collect/index.ts';
import type { Aim, CollectGoal, LoggedActivity, Profile } from '../model/types.ts';
import { aimParts, servesPart } from './aimParts.ts';
import { act, input, profile } from './fixtures.ts';
import { amountThatFits, asksMore, forNumberIn, numberPace, sessionsForNumber } from './pace.ts';
import { planWeek } from './plan.ts';

const TODAY = '2026-07-01';
const run = (start: string, distanceKm?: number, activityTypeId = 'jogging'): LoggedActivity => ({
  id: `${activityTypeId}${start}`,
  profileId: 'p-a',
  activityTypeId,
  start: `${start}T18:00`,
  durationMin: 40,
  ...(distanceKm === undefined ? {} : { distanceKm }),
  source: 'manual',
});
/** Eight weeks with 6 km each. */
const steady = Array.from({ length: 8 }, (_, i) =>
  run(new Date(Date.UTC(2026, 4, 8 + i * 7)).toISOString().slice(0, 10), 6),
);
const year = (target: number): CollectGoal => ({
  id: 'n',
  kind: 'year',
  year: 2026,
  unit: 'km',
  target,
  activityTypeIds: ['jogging'],
});
const at = (logs: LoggedActivity[] = steady, over: Partial<CollectInput> = {}): CollectInput => ({
  profile: profile(),
  logs,
  sets: [],
  blocks: [],
  catalogue: activityCatalogue,
  exercises: [],
  rules: knowledgeRules,
  today: TODAY,
  ...over,
});

describe('what a number means for a week (#347)', () => {
  it('spreads what is left over the weeks that are left, next to what the person did lately', () => {
    const pace = numberPace(year(204), at());
    expect(pace.left).toBe(156);
    expect(pace.weeks).toBeCloseTo(26.1, 1);
    expect(pace.perWeek).toBeCloseTo(5.97, 1);
    expect(pace.lately).toBeCloseTo(6, 0);
    expect(asksMore(pace)).toBe(false);
  });

  it('is somebody’s own: the same amount asks more of one than of another, and an amount that fits is offered', () => {
    const pace = numberPace(year(1000), at());
    expect(asksMore(pace)).toBe(true);
    // 48 km done and 26 weeks like the last ones.
    expect(amountThatFits(year(1000), pace)).toBe(200);
    expect(asksMore(numberPace(year(1000), at([])))).toBe(false);
    expect(amountThatFits(year(1000), numberPace(year(1000), at([])))).toBeUndefined();
  });

  it('takes a single outing for no weekly habit, and has no pace without an end', () => {
    expect(numberPace(year(100), at([run('2026-06-30', 10)])).lately).toBe(5);
    const open: CollectGoal = { id: 'n', kind: 'total', unit: 'days', target: 50, since: '2026-06-01' };
    const pace = numberPace(open, at());
    expect(pace.left).toBe(46);
    expect(pace.perWeek).toBeUndefined();
    expect(numberPace(open, at(), '2026-08-05').perWeek).toBeCloseTo(9.2);
  });

  it('counts from the start of a year that has not begun', () => {
    const next = { ...year(520), year: 2027 } as CollectGoal;
    expect(numberPace(next, at()).perWeek).toBeCloseTo(10, 0);
    expect(sessionsForNumber(next, at())).toBe(0);
  });

  it('turns kilometres into sessions of the length the person usually goes', () => {
    expect(sessionsForNumber(year(204), at())).toBe(1);
    expect(sessionsForNumber(year(360), at())).toBe(2);
    expect(sessionsForNumber(year(360), at([]))).toBe(1);
    expect(sessionsForNumber(year(40), at())).toBe(0);
    expect(sessionsForNumber({ ...year(130), unit: 'sessions' } as CollectGoal, at())).toBe(5);
  });
});

describe('a number about one sport in the week (#347)', () => {
  const aim: Aim = { id: 'a', kind: 'number', since: '2026-01-01', collectId: 'n' };
  const person = (over: Partial<Profile>) => profile({ goals: [{ kind: 'sessions', target: 4 }], ...over });
  const parts = (p: Profile, forNumber?: number) =>
    aimParts(p, activityCatalogue, knowledgeRules, forNumber).map((x) => `${x.activityTypeId}:${x.target}`);

  it('asks for what the amount needs, never for more than half of the weekly goal', () => {
    const p = person({ aim, collectGoals: [year(300)] });
    expect([0, 1, 2, 9].map((n) => parts(p, n))).toEqual([[], ['jogging:1'], ['jogging:2'], ['jogging:2']]);
    expect(parts(person({ aim, collectGoals: [{ ...year(300), activityTypeIds: undefined } as CollectGoal] }))).toEqual(
      [],
    );
    expect(
      parts(person({ aim, collectGoals: [year(300)], activityMix: [{ activityTypeId: 'jogging', amount: 'off' }] }), 2),
    ).toEqual([]);
  });

  it('stays the same while the week is played', () => {
    const p = person({ aim, collectGoals: [year(360)] });
    const facts = { catalogue: activityCatalogue, rules: knowledgeRules };
    const now = forNumberIn(p, TODAY, { ...facts, logs: steady });
    expect(now).toBe(2);
    expect(forNumberIn(p, TODAY, { ...facts, logs: [...steady, run('2026-07-02', 60)] })).toBe(now);
    expect(forNumberIn(person({}), TODAY, { ...facts, logs: steady })).toBe(0);
  });

  it('brings a bigger amount more often into the plan', () => {
    const runs = (target: number) => {
      const base = input({ programmes: [], anchors: [] });
      const goal = { ...year(target), year: Number(base.weekStart.slice(0, 4)) + 1 } as CollectGoal;
      const weekStart = `${goal.kind === 'year' ? goal.year : 0}-03-01`;
      const before = [7, 14, 21, 28].map((n) =>
        run(new Date(Date.parse(weekStart) - n * 86_400_000).toISOString().slice(0, 10), 6),
      );
      return planWeek({
        ...base,
        weekStart,
        logs: before,
        profiles: [person({ aim, collectGoals: [goal], hobbies: ['jogging', 'mtb', 'yoga', 'hiking'] })],
      }).proposals.filter((x) => x.session.activityTypeId === 'jogging').length;
    };
    expect(runs(2000)).toBeGreaterThan(runs(100));
    expect(runs(2000)).toBeLessThanOrEqual(2);
  });
});

describe('goals about one sport (#347)', () => {
  const parts = (over: Partial<Profile>) =>
    aimParts(profile({ goals: [{ kind: 'sessions', target: 4 }], ...over }), activityCatalogue, knowledgeRules);
  const about = (kind: Aim['kind'], activityTypeId?: string): Aim => ({
    id: 'a',
    kind,
    since: TODAY,
    ...(activityTypeId ? { activityTypeId } : {}),
  });

  it('asks for a sport Weekbeat never plans only as often as the person has dates', () => {
    const date = (day: 2 | 4) => ({ id: `${day}`, activityTypeId: 'handball', day, time: '19:00', durationMin: 90 });
    expect(parts({ aim: about('sport', 'handball') })[0]!.target).toBe(1);
    expect(parts({ aim: about('sport', 'handball'), fixedDates: [date(2), date(4)] })[0]!.target).toBe(2);
    expect(parts({ aim: about('sport', 'bouldering') })[0]!.target).toBe(2);
  });

  it('asks a big day without a distance and a skill in the pool for one session a week', () => {
    expect(parts({ aim: about('day', 'padel') })).toMatchObject([{ id: 'sport', target: 1 }]);
    expect(parts({ aim: about('day') })).toEqual([]);
    expect(parts({ aim: about('skill', 'swimming-laps') })).toMatchObject([
      { activityTypeId: 'swimming-laps', target: 1 },
    ]);
    // An id the catalogue does not know, from a goal saved before: nothing to ask for, and nothing to name.
    expect(parts({ aim: about('skill', 'swimming') })).toEqual([]);
    expect(parts({ aim: about('skill') })).toEqual([]);
  });

  it('counts hikes of every length for a hike', () => {
    const [part] = parts({ aim: about('sport', 'hiking') });
    expect(['hiking', 'day-hike', 'jogging'].map((id) => servesPart(part!, act(id), knowledgeRules))).toEqual([
      true,
      true,
      false,
    ]);
  });
});
