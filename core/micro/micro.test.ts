import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { Household, PracticeBlock, PracticeSet } from '../model/types.ts';
import { profile } from '../planner/fixtures.ts';
import {
  MICRO_ROUTINES,
  familyLevels,
  familyOf,
  householdCounter,
  ownTests,
  routinesFor,
  setCap,
  variantOfDay,
  weeklyCounter,
  weeklySetGoal,
} from './index.ts';

const ex = (id: string) => exerciseLibrary.find((e) => e.id === id)!;
// 2026-11-30 is a Monday (date -d 2026-11-30 +%A); its day number is 20787, a multiple of 3.
const set = (at: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: at + JSON.stringify(over),
  profileId: 'p-a',
  exerciseId: 'push-up',
  at,
  source: 'tap',
  ...over,
});
const test = (at: string, exerciseId: string, reps: number, profileId = 'p-a') =>
  set(at, { exerciseId, reps, test: true, profileId });

describe('micro routines', () => {
  it('log only catalogue activities and name only known rules', () => {
    const rules = new Set(knowledgeRules.map((r) => r.id));
    for (const r of MICRO_ROUTINES) {
      expect(activityCatalogue.map((a) => a.id)).toContain(r.activityTypeId);
      expect(r.name.de && r.name.en && r.how.de && r.how.en).toBeTruthy();
      for (const id of r.ruleIds) expect(rules).toContain(id);
    }
  });

  it('offers two routines a day, the same on the same day, others on the next', () => {
    expect(routinesFor('2026-12-01')).toHaveLength(2);
    expect(routinesFor('2026-12-01')).toEqual(routinesFor('2026-12-01'));
    expect(routinesFor('2026-12-01').map((r) => r.id)).not.toEqual(routinesFor('2026-12-02').map((r) => r.id));
  });

  it('puts the micro path’s activity first', () => {
    for (const day of ['2026-11-30', '2026-12-01', '2026-12-02']) {
      expect(routinesFor(day, ['stair-climbing'])[0]!.id).toBe('stairs');
    }
  });
});

describe('weekly counter', () => {
  it('sets the weekly goal from the sourced set rules: 2–3 sets × 2 strength days', () => {
    expect(weeklySetGoal(ex('push-up'), knowledgeRules)).toMatchObject({ min: 4, max: 6 });
    // Without the rule that sets may be spread over the week, there is no weekly goal.
    const rules = knowledgeRules.filter((r) => r.id !== 'minimal-dose-frequency-free');
    expect(weeklySetGoal(ex('push-up'), rules)).toBeUndefined();
  });

  it('counts the family’s micro sets of this week, not tests, block sets or other weeks', () => {
    const sets = [
      set('2026-11-29T10:00'), // last week
      set('2026-11-30T10:00'),
      set('2026-11-30T15:00', { exerciseId: 'wide-push-up' }), // a variant counts for the family
      set('2026-12-01T10:00', { exerciseId: 'prisoner-squat' }), // another family
      set('2026-12-01T11:00', { blockId: 'b', exerciseId: undefined }), // a block set
      test('2026-12-01T12:00', 'push-up', 10),
      set('2026-12-01T13:00', { profileId: 'p-b' }), // someone else
      set('2026-12-07T10:00'), // next week
    ];
    const c = weeklyCounter({
      profile: profile(),
      familyId: 'push-up',
      sets,
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      today: '2026-12-02',
    });
    expect(c).toMatchObject({ done: 2, counted: 2, goal: { min: 4, max: 6 }, reached: false });
  });

  it('gives no credit beyond the weekly maximum and loses nothing on missed days', () => {
    const sets = Array.from({ length: 8 }, (_, i) => set(`2026-12-0${1 + (i % 2) * 3}T1${i}:00`));
    const c = weeklyCounter({
      profile: profile(),
      familyId: 'push-up',
      sets,
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      today: '2026-12-06',
    })!;
    expect(c).toMatchObject({ done: 8, counted: 6, reached: true });
  });

  it('does not count paused days', () => {
    const c = weeklyCounter({
      profile: profile({ pauses: [{ from: '2026-11-30', to: '2026-11-30' }] }),
      familyId: 'push-up',
      sets: [set('2026-11-30T10:00'), set('2026-12-01T10:00')],
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      today: '2026-12-01',
    });
    expect(c?.done).toBe(1);
  });

  it('caps a set at the person’s own test minus the reps in reserve', () => {
    const tests = ownTests('p-a', [test('2026-11-30T10:00', 'push-up', 10)], []);
    expect(setCap(ex('push-up'), tests, knowledgeRules)?.reps).toEqual({ min: 7, max: 8 });
    expect(setCap(ex('wide-push-up'), tests, knowledgeRules)).toBeUndefined();
  });
});

describe('Variante des Tages', () => {
  it('reads the family’s levels from its easier and harder links', () => {
    const levels = familyLevels('push-up', exerciseLibrary);
    expect(Object.fromEntries(levels)).toEqual({
      'push-up': 0,
      'wide-push-up': 0,
      'close-grip-push-up': 0,
      'knee-push-up': -1,
      'incline-push-up': -1,
      'decline-push-up': 1,
      'three-point-push-up': 1,
    });
    expect(familyOf('wide-push-up', exerciseLibrary)).toBe('push-up');
  });

  const day = (d: string, tests: ReturnType<typeof ownTests>) =>
    variantOfDay({ familyId: 'push-up', exercises: exerciseLibrary, tests, rules: knowledgeRules, day: d });

  it('rotates through the person’s level, the same variant on the same day', () => {
    const tests = ownTests('p-a', [test('2026-11-30T10:00', 'push-up', 10)], []);
    const ids = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((d) => day(d, tests)!.exercise.id);
    expect(ids).toEqual(['close-grip-push-up', 'push-up', 'wide-push-up', 'close-grip-push-up']);
    expect(day('2026-12-01', tests)).toMatchObject({ level: 0, dose: { reps: { min: 7, max: 8 } } });
    // Not tested yet: no dose, test it first.
    expect(day('2026-12-02', tests)!.dose).toBeUndefined();
  });

  it('moves up with a test of a harder variant, from blocks too', () => {
    const block: PracticeBlock = {
      id: 'b',
      profileId: 'p-a',
      exerciseId: 'decline-push-up',
      startOn: '2026-11-16',
      weeks: 2,
      weekdays: [1, 3, 5],
      setsPerDay: 2,
      test: { on: '2026-11-16', reps: 4 },
      retest: { on: '2026-11-29', reps: 6 },
    };
    const tests = ownTests('p-a', [test('2026-11-30T10:00', 'push-up', 10)], [block]);
    expect(day('2026-12-01', tests)!.level).toBe(1);
    expect(['decline-push-up', 'three-point-push-up']).toContain(day('2026-12-01', tests)!.exercise.id);
  });

  it('stays at the easiest level when every test is too hard, and offers the tested one instead', () => {
    const tooHard = ownTests('p-a', [test('2026-11-30T10:00', 'push-up', 2)], []);
    expect(day('2026-12-01', tooHard)!.level).toBe(-1);
    const tests = ownTests(
      'p-a',
      [test('2026-11-30T10:00', 'push-up', 10), test('2026-11-30T11:00', 'wide-push-up', 2)],
      [],
    );
    expect(day('2026-12-02', tests)).toMatchObject({ exercise: { id: 'wide-push-up' }, insteadId: 'push-up' });
  });
});

describe('household counter', () => {
  const household: Household = {
    id: 'h',
    name: 'H',
    memberIds: ['p-a', 'p-b'],
    sharedGoals: [],
    gameMode: 'cooperative',
  };
  const sets = [
    test('2026-11-30T09:00', 'push-up', 10),
    test('2026-11-30T09:00', 'knee-push-up', 8, 'p-b'),
    set('2026-11-30T10:00'),
    set('2026-11-30T11:00', { profileId: 'p-b', exerciseId: 'knee-push-up' }),
    set('2026-12-01T11:00', { profileId: 'p-b', exerciseId: 'knee-push-up' }),
  ];
  const run = (h: Household) =>
    householdCounter({
      household: h,
      profiles: [profile(), profile({ id: 'p-b' })],
      familyId: 'push-up',
      sets,
      blocks: [],
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      today: '2026-12-01',
    });

  it('fills one shared counter in a cooperative household, nothing per person', () => {
    expect(run(household)).toEqual({ done: 3, goal: { min: 8, max: 12 }, members: 2 });
  });

  it('is off outside cooperative mode', () => {
    expect(run({ ...household, gameMode: 'solo' })).toBeUndefined();
    expect(run({ ...household, gameMode: 'competitive' })).toBeUndefined();
  });
});
