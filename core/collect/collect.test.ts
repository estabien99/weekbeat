import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import {
  MAX_COLLECT_GOALS,
  WeekbeatDB,
  collectProgress,
  endCollectGoal,
  exportAll,
  importAll,
  saveCollectGoal,
  suggestCollect,
  type CollectInput,
  type LoggedActivity,
  type NumberGoal,
  type PracticeBlock,
  type PracticeSet,
  type YearGoal,
} from '../index.ts';
import { validateRows } from '../model/validate.ts';
import { profile } from '../planner/fixtures.ts';

const TODAY = '2026-11-18';
let n = 0;
const ride = (day: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `l${++n}`,
  profileId: 'p-a',
  activityTypeId: 'mtb',
  start: `${day}T18:00`,
  durationMin: 60,
  distanceKm: 20,
  source: 'manual',
  ...over,
});
const set = (day: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `s${++n}`,
  profileId: 'p-a',
  exerciseId: 'push-up',
  at: `${day}T10:00`,
  source: 'tap',
  ...over,
});
const input = (over: Partial<CollectInput> = {}): CollectInput => ({
  profile: profile(),
  logs: [],
  sets: [],
  blocks: [],
  catalogue: activityCatalogue,
  exercises: exerciseLibrary,
  rules: knowledgeRules,
  today: TODAY,
  ...over,
});
const year = (over: Partial<YearGoal> = {}): YearGoal => ({
  id: 'y',
  kind: 'year',
  year: 2026,
  unit: 'km',
  target: 1500,
  activityTypeIds: ['mtb'],
  ...over,
});
const number = (over: Partial<NumberGoal> = {}): NumberGoal => ({
  id: 'n',
  kind: 'number',
  exerciseId: 'push-up',
  target: 1000,
  since: '2026-11-02',
  ...over,
});

describe('so much from a day on (#288)', () => {
  it('counts from its first day, across the turn of the year', () => {
    const logs = [ride('2026-11-01'), ride('2026-11-02'), ride('2026-12-31'), ride('2027-01-02')];
    const goal = { id: 't', kind: 'total' as const, unit: 'km' as const, target: 500, since: '2026-11-02' };
    expect(collectProgress(goal, input({ logs, today: '2027-01-05' }))).toMatchObject({ done: 60, state: 'running' });
    expect(collectProgress({ ...goal, target: 50 }, input({ logs, today: '2027-01-05' }))).toMatchObject({
      done: 50,
      reached: true,
    });
  });
});

describe('a goal for a year', () => {
  it('adds up the whole year, the time before it was set too, and no other year', () => {
    const logs = [ride('2025-12-31'), ride('2026-01-01'), ride('2026-11-18', { distanceKm: 12.3 }), ride('2026-11-19')];
    expect(collectProgress(year(), input({ logs }))).toMatchObject({ done: 32.3, reached: false, state: 'running' });
  });

  it('counts only what the goal is about, only the person’s own, and an outing in two logs once', () => {
    const main = ride('2026-05-01', { distanceKm: undefined });
    const logs = [
      main,
      ride('2026-05-01', { distanceKm: 31, mergedIntoId: main.id, source: 'garmin' }),
      ride('2026-05-02', { activityTypeId: 'jogging' }),
      ride('2026-05-03', { profileId: 'p-b' }),
    ];
    expect(collectProgress(year(), input({ logs })).done).toBe(31);
    expect(collectProgress(year({ unit: 'sessions' }), input({ logs })).done).toBe(1);
    expect(collectProgress(year({ unit: 'sessions', activityTypeIds: undefined }), input({ logs })).done).toBe(2);
  });

  it('counts a day once, and short exercises not at all', () => {
    const logs = [
      ride('2026-05-01'),
      ride('2026-05-01', { start: '2026-05-01T08:00' }),
      ride('2026-05-02', { micro: true }),
    ];
    const goal = year({ unit: 'days', target: 100, activityTypeIds: undefined });
    expect(collectProgress(goal, input({ logs })).done).toBe(1);
  });

  it('never shows more than the goal', () => {
    const logs = [ride('2026-05-01'), ride('2026-05-02')];
    expect(collectProgress(year({ target: 30 }), input({ logs }))).toMatchObject({ done: 30, reached: true });
  });

  it('waits for its year and stays as it was afterwards', () => {
    const logs = [ride('2026-05-01')];
    expect(collectProgress(year({ year: 2027 }), input({ logs }))).toMatchObject({ done: 0, state: 'ahead' });
    expect(collectProgress(year(), input({ logs, today: '2027-01-01' }))).toMatchObject({ done: 20, state: 'over' });
  });

  it('counts nothing on paused days or while the health check holds the plan', () => {
    const logs = [ride('2026-05-01'), ride('2026-06-10')];
    const paused = profile({ pauses: [{ from: '2026-05-01', to: '2026-05-07' }] });
    expect(collectProgress(year(), input({ logs, profile: paused })).done).toBe(20);
    const held = profile({ health: { checkedOn: '2026-06-01', flagged: true } });
    expect(collectProgress(year(), input({ logs, profile: held })).done).toBe(20);
  });
});

describe('a number of repetitions', () => {
  const done = (sets: PracticeSet[], blocks: PracticeBlock[] = [], goal = number()) =>
    collectProgress(goal, input({ sets, blocks }));

  it('adds sets of the exercise and its variants from the day it was set', () => {
    const sets = [
      set('2026-11-01', { reps: 50 }),
      set('2026-11-02', { reps: 10 }),
      set('2026-11-03', { reps: 8, exerciseId: 'knee-push-up' }),
      set('2026-11-04', { reps: 30, exerciseId: 'bridge' }),
      set('2026-11-04', { reps: 30, profileId: 'p-b' }),
    ];
    expect(done(sets).done).toBe(18);
  });

  it('counts a day only up to the limit', () => {
    const sets = [1, 2, 3].map(() => set(TODAY, { reps: 40 }));
    expect(done([...sets, set('2026-11-17', { reps: 40 })])).toMatchObject({ done: 100, today: 60 });
  });

  it('takes a tap without a number for a set after the own test, and for nothing without one', () => {
    expect(done([set('2026-11-05')]).done).toBe(0);
    // Tested 12: with two to three in reserve a set is at least 9. A later test changes nothing about it.
    const sets = [set('2026-11-04', { reps: 12, test: true }), set('2026-11-05')];
    expect(done(sets).done).toBe(21);
    expect(done([...sets, set('2026-11-06', { reps: 20, test: true })]).done).toBe(41);
  });

  it('counts the sets of a practice block of that exercise', () => {
    const block: PracticeBlock = {
      id: 'b',
      profileId: 'p-a',
      exerciseId: 'push-up',
      startOn: '2026-11-09',
      weeks: 2,
      weekdays: [1, 3],
      setsPerDay: 2,
      test: { on: '2026-11-09', reps: 12 },
    };
    const sets = [set('2026-11-11', { exerciseId: undefined, blockId: 'b' })];
    expect(done(sets, [block]).done).toBe(9);
    expect(done(sets, [{ ...block, exerciseId: 'bridge' }]).done).toBe(0);
  });
});

describe('a suggested amount', () => {
  it('goes on as in the last weeks until the end of the year, rounded down', () => {
    const logs = [ride('2026-03-01', { distanceKm: 500 }), ride('2026-10-20', { distanceKm: 80 })];
    // 580 km so far, and 43 more days at 80 km in 56 days.
    expect(suggestCollect(year(), input({ logs }))).toBe(640);
    // A whole year at that pace: 365 × 80 / 56 = 521.
    expect(suggestCollect(year({ year: 2027 }), input({ logs }))).toBe(520);
  });

  it('says nothing without anything lately', () => {
    expect(suggestCollect(year(), input({ logs: [ride('2026-03-01')] }))).toBeUndefined();
    expect(suggestCollect(number(), input())).toBeUndefined();
  });

  it('names a number beyond what the last weeks had, and days a year has', () => {
    expect(suggestCollect(number(), input({ sets: [set('2026-11-10', { reps: 120 })] }))).toBe(500);
    const logs = Array.from({ length: 56 }, (_, i) =>
      ride(new Date(Date.UTC(2026, 10, 18 - i)).toISOString().slice(0, 10)),
    );
    expect(suggestCollect(year({ year: 2027, unit: 'days' }), input({ logs }))).toBe(360);
  });
});

describe('saving them', () => {
  let db: WeekbeatDB;
  afterEach(() => db.delete());
  const fresh = async () => {
    db = new WeekbeatDB(`collect-${++n}`);
    await db.profiles.add(profile());
    return async () => (await db.profiles.get('p-a'))!;
  };

  it('adds, changes and ends one, and leaves the weekly goal alone', async () => {
    const me = await fresh();
    const before = await me();
    await saveCollectGoal(db, 'p-a', year(), TODAY);
    await saveCollectGoal(db, 'p-a', number(), TODAY);
    await saveCollectGoal(db, 'p-a', year({ target: 2000 }), TODAY);
    expect((await me()).collectGoals).toEqual([year({ target: 2000 }), number()]);
    await endCollectGoal(db, 'p-a', 'y', TODAY);
    await endCollectGoal(db, 'p-a', 'n', TODAY);
    expect(await me()).toEqual(before);
  });

  it('refuses amounts, years and numbers of goals that make no sense', async () => {
    await fresh();
    const save = (g: YearGoal | NumberGoal) => saveCollectGoal(db, 'p-a', g, TODAY);
    for (const target of [0, 1.5, Number.NaN, 1_000_000])
      await expect(save(number({ target }))).rejects.toMatchObject({ field: 'collectTarget' });
    await expect(save(year({ year: 2025 }))).rejects.toMatchObject({ field: 'collectYear' });
    await expect(save(year({ unit: 'days', target: 400 }))).rejects.toMatchObject({ field: 'collectDays' });
    for (let i = 0; i < MAX_COLLECT_GOALS; i++) await save(number({ id: `n${i}` }));
    await expect(save(year())).rejects.toMatchObject({ field: 'collectMany' });
  });

  it('survives export and import, and an import with a broken one is refused', async () => {
    await fresh();
    await saveCollectGoal(db, 'p-a', year(), TODAY);
    const file = await exportAll(db);
    await importAll(db, JSON.parse(JSON.stringify(file)));
    expect((await db.profiles.get('p-a'))!.collectGoals).toEqual([year()]);
    const row = (g: object) => validateRows('profiles', [{ ...profile(), collectGoals: [g] }]);
    expect(row(number())).toBeNull();
    for (const bad of [{ ...year(), unit: 'miles' }, { ...number(), year: 2026 }, { kind: 'toString' }, { id: 'x' }])
      expect(row(bad)).not.toBeNull();
  });
});
