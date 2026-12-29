import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, PlannedSession, PracticeBlock, PracticeSet, Profile } from '../model/types.ts';
import type { GameInput } from './state.ts';
import { WEEKS_SHOWN, firstTimes, lastWeeks, thenAndNow } from './weeks.ts';

// Mondays: 2026-11-09, 2026-11-16, 2026-11-23; today is a Wednesday.
const TODAY = '2026-11-25';

const profile = (over: Partial<Profile> = {}): Profile => ({
  id: 'p',
  householdId: 'h',
  name: 'A',
  lang: 'de',
  level: 'beginner',
  goals: [{ kind: 'sessions', target: 2 }],
  hobbies: [],
  limitations: [],
  game: { enabled: false },
  ...over,
});

let n = 0;
const log = (start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `l${++n}`,
  profileId: 'p',
  activityTypeId: 'yoga',
  start,
  durationMin: 45,
  source: 'manual',
  ...over,
});

const weeks = (logs: LoggedActivity[], over: Partial<GameInput> = {}) =>
  lastWeeks({
    profile: profile(),
    logs,
    planned: [],
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today: TODAY,
    ...over,
  });

describe('lastWeeks', () => {
  it('starts with the running week and goes back to the first one with something in it', () => {
    const w = weeks([log('2026-11-10T18:00'), log('2026-11-24T18:00')]);
    expect(w.map((x) => [x.weekStart, x.running, x.amounts.sessions])).toEqual([
      ['2026-11-23', true, 1],
      ['2026-11-16', false, 0],
      ['2026-11-09', false, 1],
    ]);
  });

  it('shows the last weeks only', () => {
    expect(weeks([log('2025-11-10T18:00')])).toHaveLength(WEEKS_SHOWN);
    expect(weeks([])).toHaveLength(1);
  });

  it('adds up everything done, also beyond the goal, each outing once', () => {
    const ride = log('2026-11-17T18:00', { activityTypeId: 'mtb', durationMin: 90, distanceKm: 20.24 });
    const w = weeks([
      ride,
      log('2026-11-17T18:05', { activityTypeId: 'mtb', durationMin: 95, distanceKm: 21.04, mergedIntoId: ride.id }),
      log('2026-11-18T18:00'),
      log('2026-11-19T18:00'),
      log('2026-11-19T12:00', { micro: true, durationMin: 5 }),
      log('2026-11-19T18:00', { profileId: 'other' }),
    ])[1]!;
    expect(w.amounts).toEqual({ sessions: 3, minutes: 95 + 45 + 45 + 5, km: 21 });
    expect(w).toMatchObject({ status: 'met', microMinutes: 5 });
  });

  it('leaves out paused days and later days, and names the planned session', () => {
    const planned = { id: 's', profileId: 'p', start: '2026-11-16T18:00', meet: { with: 'Sam' } } as PlannedSession;
    const [now, before] = weeks(
      [log('2026-11-16T18:00', { plannedSessionId: 's' }), log('2026-11-19T18:00'), log('2026-11-27T18:00')],
      { planned: [planned], profile: profile({ pauses: [{ from: '2026-11-18', to: '2026-11-20' }] }) },
    );
    expect(now!.amounts.sessions).toBe(0);
    expect(before).toMatchObject({ status: 'paused', amounts: { sessions: 1 } });
    expect(before!.done[0]!.planned?.meet?.with).toBe('Sam');
  });
});

describe('thenAndNow', () => {
  const test = (at: string, over: Partial<PracticeSet>): PracticeSet => ({
    id: `t${++n}`,
    profileId: 'p',
    exerciseId: 'push-up',
    at: `${at}T08:00`,
    source: 'tap',
    test: true,
    ...over,
  });

  it('takes the first and the latest test, from the counter and from blocks', () => {
    const block = {
      profileId: 'p',
      exerciseId: 'push-up',
      test: { on: '2026-10-01', reps: 10 },
      retest: { on: '2026-10-28', reps: 14 },
    } as PracticeBlock;
    expect(thenAndNow('p', [test('2026-11-20', { reps: 18 })], [block], TODAY)).toEqual([
      {
        exerciseId: 'push-up',
        unit: 'reps',
        first: { on: '2026-10-01', value: 10 },
        latest: { on: '2026-11-20', value: 18 },
      },
    ]);
  });

  it('counts seconds for a hold and needs two different days', () => {
    const plank = (at: string, seconds: number) => test(at, { exerciseId: 'plank', seconds });
    expect(thenAndNow('p', [plank('2026-10-01', 30)], [], TODAY)).toEqual([]);
    expect(thenAndNow('p', [plank('2026-10-01', 30), plank('2026-10-01', 40)], [], TODAY)).toEqual([]);
    expect(thenAndNow('p', [plank('2026-11-01', 45), plank('2026-10-01', 30)], [], TODAY)).toMatchObject([
      { unit: 'seconds', first: { value: 30 }, latest: { value: 45 } },
    ]);
  });

  it('gives only the latest when it is lower, and nothing of other people', () => {
    const sets = [test('2026-10-01', { reps: 20 }), test('2026-11-01', { reps: 12 })];
    expect(thenAndNow('p', sets, [], TODAY)).toEqual([
      { exerciseId: 'push-up', unit: 'reps', latest: { on: '2026-11-01', value: 12 } },
    ]);
    expect(thenAndNow('other', sets, [], TODAY)).toEqual([]);
  });
});

describe('firstTimes', () => {
  it('names sports that joined after the first week, newest first', () => {
    const logs = [
      log('2026-10-05T18:00'),
      log('2026-10-07T18:00', { activityTypeId: 'hiking' }),
      log('2026-10-20T18:00', { activityTypeId: 'day-hike' }),
      log('2026-10-21T18:00', { activityTypeId: 'mtb' }),
      log('2026-11-20T18:00', { activityTypeId: 'mtb' }),
      log('2026-11-21T18:00', { activityTypeId: 'running' }),
    ];
    expect(firstTimes('p', logs, '2026-09-07', TODAY)).toEqual([
      { activityTypeId: 'running', on: '2026-11-21' },
      { activityTypeId: 'mtb', on: '2026-10-21' },
    ]);
    expect(firstTimes('p', logs, '2026-11-01', TODAY).map((f) => f.activityTypeId)).toEqual(['running']);
    expect(firstTimes('p', [], '2026-11-01', TODAY)).toEqual([]);
  });
});
