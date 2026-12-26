import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { LoggedActivity, PlannedSession } from '../model/types.ts';
import { bandWeek } from './band.ts';

const week = { start: '2026-11-23', end: '2026-11-29' };
const log = (id: string, start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p',
  activityTypeId: 'cycling',
  start,
  durationMin: 60,
  source: 'manual',
  ...over,
});
const plan = (id: string, start: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p',
  activityTypeId: 'cycling',
  start,
  durationMin: 60,
  distanceKm: 20,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const goals = [
  { kind: 'distance' as const, target: 50, activityTypeIds: ['cycling'] },
  { kind: 'sessions' as const, target: 2, categories: ['strength'] },
];

describe('the band’s week (#210)', () => {
  it('adds up what is done and what is planned, only for this person and this week', () => {
    const logs = [
      log('l1', '2026-11-24T18:00', { distanceKm: 18.2, plannedSessionId: 's1' }),
      log('l2', '2026-11-17T18:00', { distanceKm: 40 }),
      log('l3', '2026-11-25T18:00', { distanceKm: 40, profileId: 'q' }),
      log('l4', '2026-11-26T18:00', { activityTypeId: 'weight-training' }),
    ];
    const sessions = [
      plan('s1', '2026-11-24T18:00', { status: 'done' }),
      plan('s2', '2026-11-27T18:00'),
      plan('s3', '2026-11-28T18:00', { status: 'skipped' }),
    ];
    const parts = bandWeek({ id: 'p', goals }, week, logs, sessions, activityCatalogue);
    expect(parts.map((p) => [p.done, p.planned])).toEqual([
      [18.2, 20],
      [1, 0],
    ]);
  });

  it('is empty with one goal for the whole week, and uses the goals a past week had', () => {
    const one = [{ kind: 'sessions' as const, target: 3 }];
    expect(bandWeek({ id: 'p', goals: one }, week, [], [], activityCatalogue)).toEqual([]);
    const changed = { id: 'p', goals: one, goalHistory: [{ week: '2026-11-30', before: goals }] };
    expect(bandWeek(changed, week, [], [], activityCatalogue)).toHaveLength(2);
  });
});
