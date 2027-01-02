import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, PracticeSet, Profile } from '../model/types.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { profile } from '../planner/fixtures.ts';
import { WEEKLY_FANS, fansOf } from './fans.ts';

// 2.11.2026 is a Monday.
const day = (n: number) => new Date(Date.UTC(2026, 10, 2 + n)).toISOString().slice(0, 10);
const log = (n: number, activityTypeId = 'jogging', over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `${n}${activityTypeId}`,
  profileId: 'p-a',
  activityTypeId,
  start: `${day(n)}T18:00`,
  durationMin: 45,
  source: 'manual',
  ...over,
});
const set = (n: number): PracticeSet => ({
  id: `s${n}`,
  profileId: 'p-a',
  exerciseId: 'plank',
  at: `${day(n)}T09:00`,
  source: 'tap',
});
const fans = (
  today: number,
  {
    logs = [],
    sets = [],
    planned = [],
    p = {},
  }: { logs?: LoggedActivity[]; sets?: PracticeSet[]; planned?: PlannedSession[]; p?: Partial<Profile> } = {},
) => fansOf({ profile: profile(p), logs, sets, planned, catalogue: activityCatalogue, today: day(today) });
const ids = (...args: Parameters<typeof fans>) => fans(...args).map((f) => f.id);

describe('the audience (#395)', () => {
  it('has the houseplant from the start, without a day', () => {
    expect(fans(0)).toEqual([{ id: 'gerda' }]);
  });

  it('gets one more with every active week, in a fixed order', () => {
    expect(fans(1, { logs: [log(1)] })).toEqual([{ id: 'gerda' }, { id: 'kalle', on: day(1) }]);
    const three = [log(1), log(3), log(8), log(22)];
    expect(fans(22, { logs: three }).filter((f) => f.on && f.id !== 'knut')).toEqual([
      { id: 'kalle', on: day(1) },
      { id: 'toni', on: day(8) },
      { id: 'heidi', on: day(22) },
    ]);
    const many = Array.from({ length: 12 }, (_, w) => log(7 * w));
    expect(ids(90, { logs: many })).toEqual(expect.arrayContaining([...WEEKLY_FANS]));
  });

  it('counts a week with one short exercise like any other', () => {
    expect(ids(9, { sets: [set(1), set(8)] })).toEqual(['gerda', 'kalle', 'toni']);
    expect(ids(9, { logs: [log(1, 'jogging', { micro: true })] })).toEqual(['gerda', 'kalle']);
  });

  it('brings the cushion after the first day without a session, once that day is over', () => {
    const logs = [log(1), log(2)];
    expect(ids(3, { logs })).not.toContain('knut');
    expect(fans(4, { logs })).toContainEqual({ id: 'knut', on: day(3) });
  });

  it('brings others for water, something new, company and coming back', () => {
    expect(ids(1, { logs: [log(1, 'swimming-laps')] })).toContain('erna');
    // Two kinds in the first week are where somebody starts, not something new.
    expect(ids(3, { logs: [log(1), log(3, 'yoga')] })).not.toContain('olga');
    expect(fans(8, { logs: [log(1), log(8, 'yoga')] })).toContainEqual({ id: 'olga', on: day(8) });
    const shared = { id: 's', withProfileIds: ['p-b'] } as unknown as PlannedSession;
    expect(ids(1, { logs: [log(1, 'jogging', { plannedSessionId: 's' })], planned: [shared] })).toContain('pingu');
    expect(ids(21, { logs: [log(1), log(21)] })).not.toContain('bruno');
    expect(fans(22, { logs: [log(1), log(22)] })).toContainEqual({ id: 'bruno', on: day(22) });
  });

  it('loses nobody through a quiet time, a pause, another goal or a late entry', () => {
    const logs = [log(1), log(8, 'yoga'), log(24)];
    const before = ids(30, { logs });
    expect(ids(200, { logs })).toEqual(before);
    expect(ids(200, { logs, p: { goals: [{ kind: 'sessions', target: 7 }], sickSince: day(40) } })).toEqual(before);
    expect(ids(30, { logs: [...logs, log(26, 'swimming-laps')] })).toEqual(expect.arrayContaining(before));
  });

  it('takes nothing from paused days, the future or other people', () => {
    const p = { pauses: [{ from: day(0), to: day(6) }] };
    expect(ids(3, { logs: [log(1)], sets: [set(2)], p })).toEqual(['gerda']);
    expect(ids(0, { logs: [log(1)] })).toEqual(['gerda']);
    expect(ids(3, { logs: [log(1, 'jogging', { profileId: 'p-b' })] })).toEqual(['gerda']);
  });
});
