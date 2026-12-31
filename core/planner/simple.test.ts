import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import type { PlanStyle, WeeklyGoal } from '../model/types.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';

const windows = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({ day, from: '09:00', to: '16:00' }));
const activities = (style: PlanStyle | undefined, hobbies: string[], goal: Partial<WeeklyGoal> = {}) => {
  const p = profile({ hobbies, goals: [{ kind: 'sessions', target: 4, ...goal }], ...(style ? { style } : {}) });
  const plan = planWeek(
    input({
      profiles: [p],
      programmes: [],
      anchors: [],
      exercises: exerciseLibrary,
      availability: [{ id: 'a', profileId: 'p-a', windows, busy: [] }],
    }),
  );
  return plan.proposals.map((x) => x.session.activityTypeId);
};

describe('the simple style (#210)', () => {
  it('plans only what the person chose, also by hand (#358); the other styles still balance it', () => {
    expect(activities('simple', ['cycling'])).toEqual(['cycling', 'cycling', 'cycling', 'cycling']);
    expect(activities('personal', ['cycling'])).toEqual(['cycling', 'cycling', 'cycling', 'cycling']);
    for (const style of [undefined, 'adventure'] as const)
      expect(new Set(activities(style, ['cycling'])).size).toBeGreaterThan(1);
  });

  it('still builds the workout when training at home is what they chose', () => {
    const p = activities('simple', ['bodyweight-moderate']);
    expect(p).toHaveLength(4);
    expect(new Set(p)).toEqual(new Set(['bodyweight-moderate']));
  });

  it('helps out where nothing chosen can meet the goal', () => {
    expect(activities('simple', []).length).toBeGreaterThan(0);
    const strength = activityCatalogue.filter((a) => a.category === 'strength').map((a) => a.id);
    const plan = activities('simple', ['cycling'], { categories: ['strength'] });
    expect(plan.some((id) => strength.includes(id))).toBe(true);
  });
});
