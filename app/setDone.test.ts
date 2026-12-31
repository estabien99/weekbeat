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

  it('says so at the first one of the skill itself, and goes on until their own number (#372)', () => {
    const last = (mark: number | undefined, ...reps: [string, number][]) => {
      const sets = reps.map(([on, n]) => set(`${on}T08:00`, { exerciseId: 'push-up', reps: n }));
      const knownStepIds = journey.steps.slice(0, -1).map((s) => s.id);
      const run = { id: 'r', profileId: 'p', journeyId: 'push-up', startedOn: '2026-11-10', knownStepIds, mark };
      return setStep(journeyProgress({ journey, run, sets, exercises: exerciseLibrary }), 'push-up', today);
    };
    expect(last(undefined, [today, 1])).toMatchObject({ first: true, counts: true });
    expect(last(undefined, ['2026-11-12', 1], [today, 1])).toMatchObject({ first: false });
    const open: [string, number][] = [
      ['2026-11-12', 1],
      ['2026-11-13', 3],
    ];
    expect(last(undefined, ...open)).toBeUndefined();
    expect(last(10, ...open)).toMatchObject({ counts: true, mark: { value: 10, best: { value: 3 }, reached: false } });
    expect(last(10, ...open, [today, 12])).toMatchObject({ mark: { reached: true } });
    expect(last(10, ...open, ['2026-11-15', 12])).toBeUndefined();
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
