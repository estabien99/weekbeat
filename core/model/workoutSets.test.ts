import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll, WeekbeatDB } from './db.ts';
import { ValidationError } from './repo.ts';
import type { LoggedActivity, PlannedSession, Profile } from './types.ts';
import { validateRows } from './validate.ts';
import { inEasyStart, lastTime, saveWorkoutSet, setRest, setsOf } from './workoutSets.ts';

const session = (id: string, start: string, status = 'accepted', profileId = 'a') =>
  ({
    id,
    profileId,
    activityTypeId: 'bodyweight-vigorous',
    start,
    durationMin: 25,
    why: { de: 'x', en: 'x' },
    status,
    workout: { templateId: 'full-body', exerciseIds: ['push-up', 'plank'] },
  }) as PlannedSession;

let db: WeekbeatDB;
beforeEach(async () => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
  await db.plannedSessions.bulkAdd([
    session('one', '2026-12-01T18:00'),
    session('two', '2026-12-08T18:00'),
    session('three', '2026-12-15T18:00'),
  ]);
});
afterEach(() => db.delete());

const save = (sessionId: string, set: number, reps: number | undefined, at: string, exerciseId = 'push-up') =>
  saveWorkoutSet(db, { sessionId, exerciseId, set, at, ...(reps === undefined ? {} : { reps }) });
const all = () => db.workoutSets.toArray();
const reps = (sets: readonly { reps?: number }[] | undefined) => sets?.map((s) => s.reps);

describe('numbers of guided workouts', () => {
  it('replaces a corrected set, keeps its time, and drops it without a number', async () => {
    await save('one', 1, 10, '2026-12-01T18:05');
    await save('one', 1, 8, '2026-12-01T18:20');
    expect(await all()).toEqual([expect.objectContaining({ profileId: 'a', set: 1, reps: 8, at: '2026-12-01T18:05' })]);
    await save('one', 1, undefined, '2026-12-01T18:21');
    expect(await all()).toEqual([]);
  });

  it('refuses what is no number of a set', async () => {
    await expect(save('one', 1, 0, '2026-12-01T18:05')).rejects.toThrow(ValidationError);
    await expect(save('one', 0, 5, '2026-12-01T18:05')).rejects.toThrow(ValidationError);
    await expect(save('nope', 1, 5, '2026-12-01T18:05')).rejects.toThrow(ValidationError);
    const hold = { sessionId: 'one', exerciseId: 'plank', set: 1, at: '2026-12-01T18:05' };
    await expect(saveWorkoutSet(db, { ...hold, seconds: 1.5 })).rejects.toThrow(ValidationError);
    await expect(saveWorkoutSet(db, { ...hold, seconds: 30, reps: 3 })).rejects.toThrow(ValidationError);
  });

  it('keeps a weight next to the number, and refuses what is none (#353)', async () => {
    const swing = { sessionId: 'one', exerciseId: 'kettlebell-swing', set: 1, at: '2026-12-01T18:05', reps: 12 };
    await saveWorkoutSet(db, { ...swing, kg: 12.5 });
    expect(await all()).toEqual([expect.objectContaining({ reps: 12, kg: 12.5 })]);
    for (const kg of [0, -4, Number.NaN, 5000])
      await expect(saveWorkoutSet(db, { ...swing, kg })).rejects.toThrow(ValidationError);
    const file = await exportAll(db);
    await db.workoutSets.clear();
    await importAll(db, file);
    expect(await all()).toEqual([expect.objectContaining({ kg: 12.5 })]);
    const [row] = await all();
    expect(validateRows('workoutSets', [{ ...row, kg: 0 }])).toContain('kg');
  });

  it('finds the latest earlier workout with the exercise', async () => {
    await save('one', 2, 9, '2026-12-01T18:08');
    await save('one', 1, 10, '2026-12-01T18:05');
    await save('two', 1, 12, '2026-12-08T18:05', 'squat');
    expect(lastTime(await all(), 'three', 'push-up')).toMatchObject({ on: '2026-12-01' });
    expect(reps(lastTime(await all(), 'three', 'push-up')?.sets)).toEqual([10, 9]);
    await save('two', 1, 7, '2026-12-08T18:15');
    await save('three', 1, 11, '2026-12-15T18:05');
    expect(reps(lastTime(await all(), 'three', 'push-up')?.sets)).toEqual([7]);
    // An older workout looks back from its own day.
    expect(reps(lastTime(await all(), 'two', 'push-up')?.sets)).toEqual([10, 9]);
    expect(lastTime(await all(), 'one', 'push-up')).toBeUndefined();
    expect(reps(setsOf(await all(), 'one', 'push-up'))).toEqual([10, 9]);
  });

  it('comes through export and import, and only with repetitions or seconds', async () => {
    await save('one', 1, 10, '2026-12-01T18:05');
    await saveWorkoutSet(db, {
      sessionId: 'one',
      exerciseId: 'plank',
      set: 1,
      at: '2026-12-01T18:10',
      seconds: 40,
    });
    const before = await all();
    const file = await exportAll(db);
    await db.workoutSets.clear();
    await importAll(db, file);
    expect(await all()).toEqual(before);
    const [row] = before;
    expect(validateRows('workoutSets', [{ ...row, reps: 5, seconds: 5 }])).toContain('reps or seconds');
    expect(validateRows('workoutSets', [{ ...row, reps: undefined, seconds: undefined }])).toContain('reps or seconds');
    // A file from before has no such table.
    const old = { ...file, version: 28, tables: { ...file.tables } };
    delete old.tables.workoutSets;
    await importAll(db, old);
    expect(await all()).toEqual([]);
  });
});

describe('rest between sets', () => {
  it('is kept per person, and can be taken back', async () => {
    await db.profiles.add({ id: 'a' } as Profile);
    await setRest(db, 'a', 90);
    expect(await db.profiles.get('a')).toEqual({ id: 'a', restSec: 90 });
    await setRest(db, 'a', undefined);
    expect(await db.profiles.get('a')).toEqual({ id: 'a' });
    await expect(setRest(db, 'a', 0)).rejects.toThrow(ValidationError);
    await expect(setRest(db, 'nobody', 60)).rejects.toThrow(ValidationError);
  });
});

describe('the first two weeks', () => {
  const activities = [
    { id: 'bodyweight-vigorous', category: 'strength' as const },
    { id: 'jogging', category: 'endurance' as const },
  ];
  const now = session('now', '2026-12-30T18:00');
  const easy = (
    planned: PlannedSession[],
    logs: Partial<LoggedActivity>[] = [],
    level: Profile['level'] = 'beginner',
  ) =>
    inEasyStart(
      { id: 'a', level },
      now,
      { planned, logs: logs.map((l) => ({ profileId: 'a', ...l }) as LoggedActivity) },
      activities,
    );

  it('are for beginners, from their first strength training on', () => {
    expect(easy([])).toBe(true);
    expect(easy([], [], 'intermediate')).toBe(false);
    expect(easy([session('x', '2026-12-17T07:00', 'done')])).toBe(true);
    expect(easy([session('x', '2026-12-16T20:00', 'done')])).toBe(false);
  });

  it('do not end through what was let go, other sports or other people', () => {
    expect(easy([session('x', '2026-11-01T18:00', 'missed')])).toBe(true);
    expect(easy([session('x', '2026-11-01T18:00', 'done', 'b')])).toBe(true);
    expect(easy([], [{ activityTypeId: 'jogging', start: '2026-11-01T18:00' }])).toBe(true);
    expect(easy([], [{ activityTypeId: 'bodyweight-vigorous', start: '2026-11-01T18:00' }])).toBe(false);
  });
});
