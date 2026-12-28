import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { beyondRestart, restartSteps } from './restart.ts';

const goal = (target: number) => profile({ goals: [{ kind: 'sessions', target }] });
const session = (id: string, day: number, over: object = {}) =>
  ({
    id,
    profileId: 'p-a',
    activityTypeId: 'yoga',
    start: `2026-11-2${day}T18:00`,
    durationMin: 60,
    status: 'accepted',
    ...over,
  }) as PlannedSession;

describe('the offer to start small (#230)', () => {
  it('shows each smaller week and the usual one', () => {
    const { steps, usual } = restartSteps(goal(4), '2026-11-23');
    expect(steps.map((s) => s.sessions)).toEqual([2, 3]);
    expect(usual).toBe(4);
    // Three quarters of two is two: that week is as usual.
    expect(restartSteps(goal(2), '2026-11-23').steps.map((s) => s.sessions)).toEqual([1]);
    // Minutes have no number of sessions.
    const minutes = restartSteps(profile({ goals: [{ kind: 'minutes', target: 150 }] }), '2026-11-23');
    expect(minutes).toMatchObject({ steps: [{ sessions: undefined }, { sessions: undefined }], usual: undefined });
  });

  it('suggests to take out what is beyond the small week, the latest first, and never a booked class', () => {
    const coming = [session('a', 4), session('b', 5), session('c', 6), session('d', 7)];
    expect(beyondRestart(goal(4), '2026-11-23', [], coming)).toEqual(['c', 'd']);
    const log = {
      id: 'l',
      profileId: 'p-a',
      activityTypeId: 'yoga',
      start: '2026-11-23T18:00',
      durationMin: 60,
      source: 'manual',
    } as unknown as LoggedActivity;
    expect(beyondRestart(goal(4), '2026-11-23', [log], coming)).toEqual(['b', 'c', 'd']);
    const booked = [...coming.slice(0, 3), session('d', 7, { booking: {} })];
    expect(beyondRestart(goal(4), '2026-11-23', [], booked)).toEqual(['b', 'c']);
    expect(beyondRestart(profile({ goals: [{ kind: 'minutes', target: 150 }] }), '2026-11-23', [], coming)).toEqual([]);
  });
});
