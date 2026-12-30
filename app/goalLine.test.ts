import { expect, it } from 'vitest';
import type { WeeklyGoal } from '../core/index.ts';
import { sessionsGoal, sessionsGoalOf } from './goalLine.ts';

const three: WeeklyGoal = { kind: 'sessions', target: 3 };

it('counts the sessions the goals ask for, and nothing it could not compare', () => {
  expect(sessionsGoal([three])).toBe(3);
  expect(sessionsGoal([three, { kind: 'sessions', target: 1, activityTypeIds: ['yoga'] }])).toBe(3);
  expect(sessionsGoal([{ kind: 'minutes', target: 150 }])).toBeUndefined();
  expect(sessionsGoal([three, { kind: 'minutes', target: 150 }])).toBeUndefined();
  expect(sessionsGoal([])).toBeUndefined();
});

it('asks for less in a quieter week', () => {
  const week = '2026-11-23'; // Monday
  const profile = { goals: [three], otherWeeks: [{ week, lighter: true as const, days: [] }] };
  expect(sessionsGoalOf(profile, week)).toBe(2);
  expect(sessionsGoalOf(profile, '2026-11-30')).toBe(3);
});
