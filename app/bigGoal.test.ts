import { describe, expect, it } from 'vitest';
import type { BigGoal, PlannedSession } from '../core/index.ts';
import { wayFrom } from './bigGoal.ts';

const TODAY = '2026-12-30'; // date -d 2026-12-30 +%A → Wednesday
const GOAL: BigGoal = {
  activityTypeId: 'cycling',
  distanceKm: 100,
  date: '2027-02-20',
  from: { distanceKm: 40, durationMin: 120 },
  since: '2026-12-20',
};
const OLD = { ...GOAL, since: '2026-06-01' };
const planned = (start: string): PlannedSession => ({
  id: start,
  profileId: 'p',
  activityTypeId: 'cycling',
  start: `${start}T10:00`,
  durationMin: 60,
  distanceKm: 20,
  why: { de: '', en: '' },
  status: 'accepted',
});

describe('the way on the page of the big goal', () => {
  it('starts this week from a recent entry', () => {
    expect(wayFrom(GOAL, 'p', [], [], TODAY)[0]).toMatchObject({ week: '2026-12-28', kind: 'grow' });
  });

  it('is empty when the entry is old and nothing was done since (#258)', () => {
    expect(wayFrom(OLD, 'p', [], [], TODAY)).toEqual([]);
  });

  it('goes on after a planned outing, as the suggestion for next week does', () => {
    const [first] = wayFrom(OLD, 'p', [], [planned('2027-01-02')], TODAY);
    expect(first).toMatchObject({ week: '2027-01-04', km: 22 });
  });

  it('still shows the day itself in its week', () => {
    expect(wayFrom({ ...OLD, date: '2027-01-02' }, 'p', [], [], TODAY)).toEqual([
      { week: '2026-12-28', km: 100, kind: 'day' },
    ]);
  });
});
