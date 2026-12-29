import { describe, expect, it } from 'vitest';
import type { Exercise, Journey, JourneyRun, PlannedSession, PracticeSet } from '../model/types.ts';
import { journeyMilestones, lastAmount } from './milestones.ts';

const text = { de: 'x', en: 'x' };
const journey = (unit: Journey['finds']['unit']): Journey => ({
  id: 'j',
  name: text,
  summary: text,
  area: 'strength',
  instrument: 'bass',
  ruleIds: [],
  steps: [{ id: 'push', exerciseId: 'push', goal: { kind: 'beat' }, sound: text }],
  finds: { unit, exerciseId: 'extra', journeyId: 'k' },
});
const exercises = [{ id: 'push' }, { id: 'easy', variantOf: 'push' }, { id: 'extra' }, { id: 'other' }] as Exercise[];
const run: JourneyRun = { id: 'r', profileId: 'p', journeyId: 'j', startedOn: '2026-11-02' };
const day = (i: number) => new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10);
const set = (on: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `${on}${JSON.stringify(over)}`,
  profileId: 'p',
  exerciseId: 'push',
  at: `${on}T10:00`,
  source: 'tap',
  ...over,
});
const of = (sets: PracticeSet[], unit: Journey['finds']['unit'] = 'reps', sessions?: PlannedSession[]) =>
  journeyMilestones({ journey: journey(unit), run, sets, exercises, ...(sessions ? { sessions } : {}) });

describe('journeyMilestones', () => {
  it('adds up clean repetitions of every variant, tests included, since the start', () => {
    const m = of([
      set(day(-1), { reps: 50 }),
      set(day(0), { reps: 10 }),
      set(day(1), { reps: 20, exerciseId: 'easy' }),
      set(day(9), { reps: 12, test: true }),
      set(day(9), { reps: 5, exerciseId: 'extra' }),
      set(day(9), { reps: 30, exerciseId: 'other' }),
      set(day(9), { reps: 30, profileId: 'q' }),
      set(day(9)),
    ]);
    expect(m).toEqual({ total: 47, found: [], next: { find: 'sound', at: 100 } });
  });

  it('opens a sound, an exercise and a direction on the day each amount is reached', () => {
    const m = of(Array.from({ length: 17 }, (_, i) => set(day(i), { reps: 60 })));
    expect(m.found).toEqual([
      { find: 'sound', at: 100, on: day(1) },
      { find: 'exercise', at: 500, on: day(8) },
      { find: 'journey', at: 1000, on: day(16) },
    ]);
    expect(m).not.toHaveProperty('next');
  });

  it('says which one comes next', () => {
    const next = (days: number) => of(Array.from({ length: days }, (_, i) => set(day(i), { reps: 60 }))).next;
    expect([1, 2, 9].map(next)).toEqual([
      { find: 'sound', at: 100 },
      { find: 'exercise', at: 500 },
      { find: 'journey', at: 1000 },
    ]);
  });

  it('never rewards one huge day', () => {
    expect(of([set(day(0), { reps: 40 }), set(day(0), { reps: 5000 })])).toMatchObject({ total: 60, found: [] });
  });

  it('counts seconds held, or practice days with finished workouts', () => {
    expect(of([set(day(0), { seconds: 30 }), set(day(1), { reps: 9 })], 'seconds').total).toBe(30);
    const workout = (status: string) =>
      ({ profileId: 'p', status, start: `${day(2)}T18:00`, workout: { exerciseIds: ['easy'] } }) as PlannedSession;
    const sets = [set(day(0)), set(day(0)), set(day(1))];
    expect(of(sets, 'days', [workout('done')]).total).toBe(3);
    expect(of(sets, 'days', [workout('planned')]).total).toBe(2);
  });
});

describe('lastAmount', () => {
  it('is the newest number the person entered, not a test or someone else’s', () => {
    const sets = [
      set(day(3), { reps: 9 }),
      set(day(1), { reps: 7 }),
      set(day(4)),
      set(day(5), { reps: 20, test: true }),
      set(day(6), { reps: 3, profileId: 'q' }),
    ];
    expect(lastAmount(sets, 'p', { id: 'push' })).toBe(9);
    expect(lastAmount(sets, 'p', { id: 'push', hold: true })).toBeUndefined();
  });
});
