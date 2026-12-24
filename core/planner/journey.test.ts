import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { input, MON, profile } from './fixtures.ts';
import { journeyDays } from './journey.ts';
import { planWeek } from './plan.ts';
import type { JourneyFocus, PlanInput } from './types.ts';

const focus = (over: Partial<JourneyFocus> = {}): JourneyFocus => ({
  profileId: 'p-a',
  journeyId: 'push-up',
  journeyName: { de: 'Liegestütz-Reise', en: 'Push-up journey' },
  exerciseId: 'knee-push-up',
  practisedOn: [],
  snacksOn: [],
  ...over,
});
const plan = (over: Partial<PlanInput> = {}, f = focus()) =>
  planWeek(
    input({ programmes: [], anchors: [], memberships: [], exercises: exerciseLibrary, journeyFocus: [f], ...over }),
  );
const days = (p: ReturnType<typeof plan>) => p.snacks.map((s) => s.on);
// Nothing else planned: a goal that is already met by none.
const noGoal = [profile({ goals: [], hobbies: [] })];
const day = (n: number) => `2026-11-${23 + n}`;

describe('journey steps in the week (#177)', () => {
  it('suggests two days with a day in between', () => {
    expect(days(plan({ profiles: noGoal }))).toEqual([MON, day(2)]);
  });

  it('starts today, and leaves out rest days and pauses', () => {
    expect(days(plan({ profiles: noGoal, notBefore: `${day(1)}T10:00` }))).toEqual([day(1), day(3)]);
    expect(days(plan({ profiles: [{ ...noGoal[0]!, restDays: [MON, day(2)] }] }))).toEqual([day(1), day(3)]);
    expect(days(plan({ profiles: [{ ...noGoal[0]!, pausedUntil: day(3) }] }))).toEqual([day(4), day(6)]);
    expect(days(plan({ profiles: [{ ...noGoal[0]!, pausedUntil: '2026-12-31' }] }))).toEqual([]);
  });

  it('counts sets, snacks and yesterday from the week before', () => {
    expect(days(plan({ profiles: noGoal }, focus({ practisedOn: [day(1)] })))).toEqual([day(3)]);
    expect(days(plan({ profiles: noGoal }, focus({ practisedOn: [day(1)], snacksOn: [day(4)] })))).toEqual([]);
    expect(days(plan({ profiles: noGoal }, focus({ practisedOn: ['2026-11-22'] })))).toEqual([day(1), day(3)]);
  });

  it('starts the workout with the step, says so, and needs no snack for those days', () => {
    const p = plan({ profiles: [profile({ hobbies: [] })] });
    const workouts = p.proposals.map((x) => x.session).filter((s) => s.workout);
    expect(workouts).toHaveLength(2);
    for (const s of workouts) {
      expect(s.workout!.exerciseIds[0]).toBe('knee-push-up');
      expect(s.workout!.exerciseIds).not.toContain('push-up');
      expect(s.why.de).toContain('Beginnt mit deinem Schritt aus „Liegestütz-Reise“.');
      expect(s.why.en).toContain('Starts with your step from "Push-up journey".');
    }
    expect(journeyDays(focus(), MON, workouts)).toHaveLength(2);
    expect(p.snacks).toEqual([]);
  });

  it('leaves the workout alone when the step does not fit, and offers snacks instead', () => {
    const plain = plan({ profiles: [profile({ hobbies: [] })], journeyFocus: [] });
    const hold = plan({ profiles: [profile({ hobbies: [] })] }, focus({ exerciseId: 'plank' }));
    expect(hold.proposals.map((x) => x.session.workout)).toEqual(plain.proposals.map((x) => x.session.workout));
    expect(
      hold.snacks.length +
        journeyDays(
          focus({ exerciseId: 'plank' }),
          MON,
          hold.proposals.map((x) => x.session),
        ).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('suggests nothing without a journey or for someone else', () => {
    expect(plan({ profiles: noGoal, journeyFocus: undefined }).snacks).toEqual([]);
    expect(plan({ profiles: noGoal }, focus({ profileId: 'p-b' })).snacks).toEqual([]);
  });
});
