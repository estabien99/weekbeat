import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addMicroSet, createHousehold, journeyProgress, type PracticeSet } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';
import { lastSetToday, nameAmount, setStep } from './setDone.ts';

const today = '2026-11-20';
const journey = journeys.find((j) => j.id === 'push-up')!;
const set = (at: string, more: Partial<PracticeSet> = {}): PracticeSet => ({
  id: at,
  profileId: 'p',
  exerciseId: 'incline-push-up',
  at,
  source: 'tap',
  ...more,
});
const step = (sets: PracticeSet[]) => {
  const run = { id: 'r', profileId: 'p', journeyId: 'push-up', startedOn: '2026-11-16' };
  return setStep(journeyProgress({ journey, run, sets, exercises: exerciseLibrary }), 'incline-push-up', today);
};

describe('after a set of the skill (#288)', () => {
  it('asks for the number while the step is open, and says what opened once there is more', () => {
    const first = set('2026-11-18T08:00', { reps: 8 });
    expect(step([first, set(`${today}T08:00`)])).toMatchObject({ counts: true, now: { toBeat: { value: 8 } } });
    const opened = step([first, set(`${today}T08:00`, { reps: 9 })]);
    expect(opened).toMatchObject({ counts: false, opened: { next: { id: 'knee-push-up' } } });
  });

  it('says nothing about an exercise that is no step now', () => {
    expect(setStep(undefined, 'plank', today)).toBeUndefined();
    const done = [set('2026-11-17T08:00', { reps: 8 }), set('2026-11-18T08:00', { reps: 9 })];
    expect(step([...done, set(`${today}T08:00`)])).toBeUndefined();
  });

  it('finds the last set of today, not a test, a block or another day', () => {
    const last = (...sets: PracticeSet[]) => lastSetToday(sets, ['incline-push-up'], today)?.id;
    expect(last(set('2026-11-19T08:00'))).toBeUndefined();
    expect(last(set(`${today}T08:00`, { test: true, reps: 5 }))).toBeUndefined();
    expect(last(set(`${today}T08:00`, { blockId: 'b' }))).toBeUndefined();
    expect(last(set(`${today}T08:00`, { exerciseId: 'plank' }))).toBeUndefined();
    expect(last(set(`${today}T18:00`), set(`${today}T08:00`))).toBe(`${today}T18:00`);
  });

  describe('on the device', () => {
    beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

    it('writes the number into the set that is in already', async () => {
      const goal = { kind: 'sessions' as const, target: 3 };
      const { profile } = await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'beginner', goal });
      const exercise = exerciseLibrary.find((e) => e.id === 'incline-push-up')!;
      const at = `${today}T08:00`;
      await addMicroSet(db, { profileId: profile.id, exerciseId: exercise.id, at, source: 'tap' });
      const [plain] = await db.practiceSets.toArray();
      const id = await nameAmount(plain!, exercise, 9);
      expect(await db.practiceSets.toArray()).toEqual([
        { id, profileId: profile.id, exerciseId: exercise.id, at, source: 'tap', reps: 9 },
      ]);
    });
  });
});
