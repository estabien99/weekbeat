import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, WeeklyGoal } from '../model/types.ts';
import { input, profile } from './fixtures.ts';
import { progress } from './score.ts';
import { buildWeek } from './week.ts';

const goal: WeeklyGoal = { kind: 'distance', target: 50, categories: ['cycling'] };
const ride = (id: string, day: number, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'cycling',
  start: `2026-11-${day}T18:00`,
  durationMin: 60,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const log = (id: string, day: number, over: Partial<LoggedActivity>): LoggedActivity => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'cycling',
  start: `2026-11-${day}T18:00`,
  durationMin: 60,
  source: 'manual',
  ...over,
});
const km = (anchors: PlannedSession[], logs: LoggedActivity[] = []) => {
  const p = profile({ goals: [goal] });
  return progress(goal, buildWeek(p, input({ profiles: [p], anchors, logs })).done);
};

describe('kilometres in the planner’s week (#210)', () => {
  it('counts what is planned, and what was really ridden once it is logged', () => {
    const planned = ride('s1', 24, { distanceKm: 20 });
    expect(km([planned])).toBe(20);
    expect(km([{ ...planned, status: 'done' }], [log('l1', 24, { plannedSessionId: 's1', distanceKm: 23.5 })])).toBe(
      23.5,
    );
    // Done without a distance: nothing is assumed.
    expect(km([{ ...planned, status: 'done' }], [log('l1', 24, { plannedSessionId: 's1' })])).toBe(0);
  });

  it('counts an outing with two logs once', () => {
    const logs = [
      log('l1', 24, { distanceKm: 20 }),
      log('l2', 24, { source: 'garmin', distanceKm: 20.4, mergedIntoId: 'l1' }),
    ];
    expect(km([], logs)).toBe(20.4);
  });
});
