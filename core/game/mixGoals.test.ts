import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, Profile, WeeklyGoal } from '../model/types.ts';
import { gameState } from './state.ts';

/** Several goals in one week (#210). Monday 2026-11-23; today is the Sunday of that week. */
const GOALS: WeeklyGoal[] = [
  { kind: 'distance', target: 50, categories: ['cycling'], lead: true },
  { kind: 'sessions', target: 1, categories: ['strength'] },
];
const log = (day: number, activityTypeId: string, distanceKm?: number): LoggedActivity => ({
  id: `${activityTypeId}-${day}`,
  profileId: 'p',
  activityTypeId,
  start: `2026-11-${day}T18:00`,
  durationMin: 60,
  source: 'manual',
  ...(distanceKm === undefined ? {} : { distanceKm }),
});
const week = (logs: LoggedActivity[], over: Partial<Profile> = {}) => {
  const profile: Profile = {
    id: 'p',
    householdId: 'h',
    name: 'A',
    lang: 'de',
    level: 'beginner',
    goals: GOALS,
    hobbies: [],
    limitations: [],
    game: { enabled: true },
    ...over,
  };
  const state = gameState({
    profile,
    logs,
    planned: [],
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today: '2026-11-29',
  })!;
  const w = state.weeks.at(-1)!;
  return { ...w, ids: w.counted.map((s) => s.primary.id) };
};

describe('a week with several goals', () => {
  it('is met when every goal is reached, kilometres included', () => {
    const logs = [log(23, 'cycling', 18.2), log(25, 'weight-training'), log(28, 'cycling', 31.8)];
    const w = week(logs);
    expect(w.goals.map((g) => g.done)).toEqual([50, 1]);
    expect(w.status).toBe('met');
    expect(week(logs.slice(0, 2)).status).toBe('open');
  });

  it('gives nothing for more of a goal that is reached', () => {
    const w = week([log(23, 'cycling', 60), log(24, 'cycling', 20), log(25, 'weight-training')]);
    expect(w.ids).toEqual(['cycling-23', 'weight-training-25']);
  });

  it('still counts a ride without known kilometres as a session', () => {
    const w = week([log(23, 'cycling')]);
    expect(w.ids).toHaveLength(1);
    expect(w.goals[0]!.done).toBe(0);
  });

  it('counts rides without kilometres only as often as goals are open (#223)', () => {
    const rides = [23, 24, 25, 26, 27, 28].map((d) => log(d, 'cycling'));
    expect(week(rides).ids).toEqual(['cycling-23', 'cycling-24']);
    // Yoga stands in as well: together no more than two.
    expect(week([log(22 + 1, 'yoga'), ...rides.slice(1)]).ids).toHaveLength(2);
    // With the kilometres reached, a further ride adds nothing, known or not.
    expect(week([log(23, 'cycling', 60), log(24, 'cycling')]).ids).toEqual(['cycling-23']);
  });

  it('lets something else stand in for an open goal, not more often than goals are open', () => {
    const w = week([log(23, 'yoga'), log(24, 'yoga'), log(25, 'yoga')]);
    expect(w.ids).toEqual(['yoga-23', 'yoga-24']);
  });

  it('keeps the person’s own weekly maximum', () => {
    const logs = [log(23, 'cycling', 10), log(24, 'cycling', 10), log(25, 'cycling', 10)];
    expect(week(logs, { game: { enabled: true, weeklyMaxSessions: 2 } }).ids).toHaveLength(2);
  });
});
