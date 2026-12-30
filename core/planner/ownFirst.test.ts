import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import type { PlannedSession, Profile } from '../model/types.ts';
import { input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import type { PlanInput } from './types.ts';

const plan = (over: Partial<Profile>, target: number, more: Partial<PlanInput> = {}) =>
  planWeek(
    input({
      profiles: [profile({ goals: [{ kind: 'sessions', target }], ...over })],
      programmes: [],
      anchors: [],
      places: [],
      memberships: [],
      exercises: exerciseLibrary,
      ...more,
    }),
  ).proposals.map((p) => p.session);
const ids = (sessions: PlannedSession[]) => sessions.map((s) => s.activityTypeId);
/** Days of the month: the test week runs from Monday 23 to Sunday 29 November 2026. */
const days = (sessions: PlannedSession[]) => sessions.map((s) => Number(s.start.slice(8, 10)));
const rides = (sessions: PlannedSession[]) => ids(sessions).filter((id) => id === 'cycling').length;
const fixed = (activityTypeId: string, day: number): PlannedSession => ({
  id: `f${day}`,
  profileId: 'p-a',
  activityTypeId,
  start: `2026-11-${day}T18:00`,
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'accepted',
});

describe('the person’s own activities come first', () => {
  it('plans the ride when there is room for one session', () => {
    expect(ids(plan({ hobbies: ['cycling'] }, 1))).toEqual(['cycling']);
  });

  it('adds the sourced balance after the ride', () => {
    expect(ids(plan({ hobbies: ['cycling'] }, 2))).toEqual(['cycling', 'jogging']);
  });

  it.each([3, 4, 5])('never plans more balancing sessions than rides (goal %i)', (target) => {
    const week = plan({ hobbies: ['cycling'] }, target);
    expect(week).toHaveLength(target);
    expect(rides(week)).toBeGreaterThanOrEqual(target / 2);
    expect(rides(week)).toBeLessThan(target);
  });

  it('counts what is already in the week', () => {
    const week = plan({ hobbies: ['cycling'] }, 3, { anchors: [fixed('jogging', 23)] });
    expect(ids(week)).toEqual(['cycling', 'cycling']);
  });

  it('does not push a hobby the person wants less of', () => {
    const week = plan({ hobbies: ['cycling'], activityMix: [{ activityTypeId: 'cycling', amount: 'less' }] }, 3);
    expect(rides(week)).toBe(1);
  });

  it('still plans without any hobby', () => {
    expect(plan({ hobbies: [] }, 2)).toHaveLength(2);
  });
});

describe('sessions spread over the week', () => {
  it.each([
    [2, [23, 26]],
    [3, [23, 25, 27]],
  ])('leaves free days between %i sessions', (target, expected) => {
    expect(days(plan({ hobbies: ['cycling'] }, target))).toEqual(expected);
  });

  it('keeps away from a fixed session', () => {
    expect(days(plan({ hobbies: ['cycling'] }, 3, { anchors: [fixed('cycling', 25)] }))).toEqual([23, 27]);
  });

  it('still reaches the goal when free days are next to each other', () => {
    const week = plan({ hobbies: ['cycling'] }, 6);
    expect(days(week)).toEqual([23, 24, 25, 26, 27, 28]);
  });

  it('counts through the week in the order of the days', () => {
    // Four sessions are picked Monday, Wednesday, Friday, then Tuesday.
    const goals = [{ kind: 'sessions' as const, target: 4, categories: ['cycling' as const] }];
    const why = plan({ hobbies: ['cycling'], goals }, 4).map((s) => /(\d) von 4\)/.exec(s.why.de)?.[1]);
    expect(why).toEqual(['1', '2', '3', '4']);
  });
});
