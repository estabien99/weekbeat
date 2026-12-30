import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PracticeSet, Profile } from '../model/types.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { profile } from '../planner/fixtures.ts';
import { starBadges, starsOf, weekChallenges, type ChallengeWeek, type WeekChallengeKey } from './weekChallenges.ts';

// 2.11.2026 is a Monday.
const day = (n: number) => new Date(Date.UTC(2026, 10, 2 + n)).toISOString().slice(0, 10);
const log = (n: number, activityTypeId: string): LoggedActivity => ({
  id: `${n}`,
  profileId: 'p-a',
  activityTypeId,
  start: `${day(n)}T18:00`,
  durationMin: 60,
  source: 'manual',
});
const set = (n: number, exerciseId: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `${n}${exerciseId}`,
  profileId: 'p-a',
  exerciseId,
  at: `${day(n)}T09:00`,
  source: 'tap',
  ...over,
});
const weeks = (
  today: string,
  { logs = [], sets = [], p = {} }: { logs?: LoggedActivity[]; sets?: PracticeSet[]; p?: Partial<Profile> } = {},
) =>
  weekChallenges({
    profile: profile({ goals: [{ kind: 'sessions', target: 3 }], ...p }),
    logs,
    planned: [],
    sets,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    exercises: exerciseLibrary,
    today,
  });
/** The week before: a run and strength, so a week with both, or with something outside, is nothing new. */
const usual = (w: number) => [log(w - 7, 'jogging'), log(w - 5, 'weight-training')];
/** The week in which a challenge has its turn, counted from the 2nd of November. */
function turn(key: WeekChallengeKey, logs: (w: number) => LoggedActivity[] = () => []) {
  const w = Array.from({ length: 24 }, (_, i) => 7 * i).find((i) =>
    weeks(day(i), { logs: logs(i) })
      .at(-1)!
      .challenges.some((c) => c.key === key),
  );
  expect(w, key).toBeDefined();
  return w!;
}
const get = (list: ChallengeWeek[], key: WeekChallengeKey) => list.at(-1)!.challenges.find((c) => c.key === key)!;

describe('three small challenges a week (#320)', () => {
  it('has one of each kind, others the week after, and the same ones all week', () => {
    const of = (d: string) =>
      weeks(d)
        .at(-1)!
        .challenges.map((c) => c.key);
    expect(
      weeks(day(0))
        .at(-1)!
        .challenges.map((c) => c.kind),
    ).toEqual(['session', 'short', 'other']);
    expect(of(day(0))).toEqual(of(day(6)));
    of(day(0)).forEach((key, i) => expect(of(day(7))[i]).not.toBe(key));
  });

  it('counts endurance and strength once each', () => {
    const w = turn('parts', usual);
    const before = usual(w);
    expect(get(weeks(day(w + 1), { logs: [...before, log(w, 'jogging'), log(w + 1, 'mtb')] }), 'parts')).toMatchObject({
      done: 1,
    });
    const both = get(
      weeks(day(w + 2), { logs: [...before, log(w, 'jogging'), log(w + 2, 'weight-training')] }),
      'parts',
    );
    expect(both).toMatchObject({ done: 2, target: 2, on: day(w + 2) });
  });

  it('never asks for more than the own weekly goal', () => {
    const w = turn('outside', usual);
    const logs = [...usual(w), ...[0, 1, 2].map((i) => log(w + i, 'weight-training'))];
    expect(get(weeks(day(w + 3), { logs }), 'outside')).toMatchObject({ done: 0, rests: true });
    // One more than the goal brings nothing.
    expect(get(weeks(day(w + 4), { logs: [...logs, log(w + 3, 'mtb')] }), 'outside')).not.toHaveProperty('on');
    // With one session a week nothing needs two.
    for (let i = 0; i < 6; i++) {
      const one = weeks(day(7 * i), { p: { goals: [{ kind: 'sessions', target: 1 }] } }).at(-1)!.challenges[0]!;
      expect(one.target).toBe(1);
    }
  });

  it('asks who only rows for nothing but rowing', () => {
    const keys = [0, 1, 2, 3, 4, 5].flatMap((i) =>
      weeks(day(7 * i), { logs: [log(7 * i - 7, 'rowing-machine')] })
        .at(-1)!
        .challenges.map((c) => c.key),
    );
    for (const key of ['parts', 'kinds', 'outside']) expect(keys).not.toContain(key);
    const w = turn('sameDay');
    const same = { logs: [log(w, 'rowing-machine')], sets: [set(w, 'plank')] };
    expect(get(weeks(day(w), same), 'sameDay').on).toBe(day(w));
  });

  it('counts short exercises by kind, by day and as new ones, tests left out', () => {
    let w = turn('moves');
    const three = [set(w, 'push-up'), set(w, 'plank'), set(w + 1, 'push-up', { id: 'x' }), set(w + 1, 'bridge')];
    expect(get(weeks(day(w + 1), { sets: three.slice(0, 3) }), 'moves')).toMatchObject({ done: 2, target: 3 });
    expect(get(weeks(day(w + 1), { sets: three }), 'moves')).toMatchObject({ on: day(w + 1) });
    w = turn('days');
    const days = [0, 0, 1, 3].map((n, i) => set(w + n, 'plank', { id: `${i}` }));
    expect(get(weeks(day(w + 3), { sets: days }), 'days')).toMatchObject({ on: day(w + 3) });
    expect(get(weeks(day(w + 3), { sets: days.map((s) => ({ ...s, test: true })) }), 'days').done).toBe(0);
    w = turn('newMove');
    const old = set(w - 7, 'plank');
    expect(get(weeks(day(w), { sets: [old, set(w, 'plank')] }), 'newMove').done).toBe(0);
    expect(get(weeks(day(w), { sets: [old, set(w, 'push-up')] }), 'newMove').on).toBe(day(w));
  });

  it('counts a planned rest day once it is over, and not one with training', () => {
    const w = turn('restDay');
    const p = { restDays: [day(w + 2)] };
    expect(get(weeks(day(w + 2), { p }), 'restDay').done).toBe(0);
    expect(get(weeks(day(w + 3), { p }), 'restDay').on).toBe(day(w + 2));
    expect(get(weeks(day(w + 3), { p, logs: [log(w + 2, 'mtb')] }), 'restDay').done).toBe(0);
  });

  it('asks for a sport from before only where there is one', () => {
    for (let i = 0; i < 6; i++) expect(weeks(day(7 * i)).at(-1)!.challenges[2]!.key).not.toBe('again');
    const old = [log(-120, 'bouldering')];
    const w = turn('again', () => old);
    expect(get(weeks(day(w), { logs: [...old, log(w, 'bouldering')] }), 'again').on).toBe(day(w));
  });

  it('rests with the plan, and keeps stars and badges whatever is set later', () => {
    const paused = { pausedUntil: day(10) };
    expect(weeks(day(0), { p: paused }).filter((w) => w.weekStart === day(0))).toEqual([]);
    const sets = Array.from({ length: 42 }, (_, i) =>
      ['push-up', 'plank', 'bridge'].map((e) => set(i, e, { id: `${i}${e}` })),
    ).flat();
    const stars = weeks(day(41), { sets });
    expect(starsOf(stars)).toBeGreaterThanOrEqual(5);
    expect(starBadges('p-a', stars).map((b) => b.key)).toContain('stars:5');
    const later = weeks(day(41), { sets, p: { goals: [{ kind: 'sessions', target: 3 }], hobbies: ['yoga'] } });
    expect(later).toEqual(stars);
  });

  it('asks nobody in a wheelchair for what is not made for them', () => {
    for (let i = 0; i < 6; i++) {
      const keys = weeks(day(7 * i), { p: { hobbies: ['wheeling'] } })
        .at(-1)!
        .challenges.map((c) => c.key);
      expect(keys).not.toContain('parts');
      expect(keys).not.toContain('stretch');
    }
  });
});
