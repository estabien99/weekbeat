import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, PathEnrollment, PracticeSet } from '../model/types.ts';
import { PATHS } from '../paths/catalogue.ts';
import { profile } from '../planner/fixtures.ts';
import { gameState } from './state.ts';
import { pathBadges, pathQuests, type PathAwardInput } from './pathAwards.ts';

// 2026-11-30 and 2026-12-07 are Mondays (date -d … +%A).
const log = (start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: start + (over.activityTypeId ?? 'bodyweight-moderate'),
  profileId: 'p-a',
  activityTypeId: 'bodyweight-moderate',
  start,
  durationMin: 20,
  source: 'manual',
  ...over,
});
const enrollment = (over: Partial<PathEnrollment> = {}): PathEnrollment => ({
  id: 'e',
  profileId: 'p-a',
  pathId: 'stay-flexible',
  startedOn: '2026-11-30',
  ...over,
});
const input = (over: Partial<PathAwardInput> = {}): PathAwardInput => ({
  profile: profile(),
  profiles: [profile()],
  enrollments: [enrollment()],
  paths: PATHS,
  logs: [],
  catalogue: activityCatalogue,
  blocks: [],
  sets: [],
  rules: knowledgeRules,
  exercises: exerciseLibrary,
  today: '2026-12-02',
  ...over,
});
/** Mobility on `n` days from `monday`, enough for every "stay-flexible" step in two weeks. */
const mobility = (monday: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${monday}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return log(`${d.toISOString().slice(0, 10)}T07:00:00`, { activityTypeId: 'stretching' });
  });
/** All three steps of "stay-flexible": step 3 opens on 12-05, so it is met in the weeks of 12-07 and 12-14 (on 12-18). */
const finished = [...mobility('2026-11-30', 5), ...mobility('2026-12-07', 5), ...mobility('2026-12-14', 5)];
const set = (exerciseId: string, at: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: exerciseId + at,
  profileId: 'p-a',
  exerciseId,
  at,
  source: 'tap',
  ...over,
});

describe('path badges', () => {
  it('awards a badge once every step of a path is met, on the day the last one was', () => {
    const logs = finished;
    expect(pathBadges(input({ logs, today: '2026-12-20' })).map((b) => b.key)).toEqual(['path-finished:stay-flexible']);
    expect(pathBadges(input({ logs: mobility('2026-11-30', 5), today: '2026-12-20' }))).toEqual([]);
  });

  it('keeps the badge after the enrollment ended and ignores other people’s paths', () => {
    const logs = finished;
    const ended = enrollment({ endedOn: '2026-12-20' });
    expect(pathBadges(input({ logs, enrollments: [ended], today: '2027-01-05' }))).toHaveLength(1);
    expect(
      pathBadges(input({ logs, enrollments: [enrollment({ profileId: 'someone' })], today: '2027-01-05' })),
    ).toEqual([]);
  });

  it('awards the variants badge only when every variant of the family was tried', () => {
    const family = exerciseLibrary.filter((e) => e.id === 'push-up' || e.variantOf === 'push-up');
    expect(family.length).toBeGreaterThanOrEqual(3);
    const sets = family.map((e, i) => set(e.id, `2026-12-0${i + 1}T08:00:00`));
    const earned = pathBadges(input({ sets, enrollments: [], today: '2026-12-20' }));
    expect(earned).toMatchObject([{ key: 'variants-tried:push-up', earnedAt: sets.at(-1)!.at }]);
    expect(pathBadges(input({ sets: sets.slice(1), enrollments: [] }))).toEqual([]);
    // Someone else's sets don't count; a test of a variant does.
    expect(pathBadges(input({ sets: sets.map((s) => ({ ...s, profileId: 'x' })), enrollments: [] }))).toEqual([]);
    expect(pathBadges(input({ sets: sets.map((s) => ({ ...s, test: true, reps: 5 })), enrollments: [] }))).toHaveLength(
      1,
    );
  });

  it('pays no XP: the game state ignores sets and paths', () => {
    const state = gameState({
      profile: profile(),
      gameMode: 'solo',
      logs: [],
      planned: [],
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today: '2026-12-02',
    });
    expect(state?.xp).toBe(0);
  });
});

describe('path quests', () => {
  it('points at the current step with this week’s progress', () => {
    const q = pathQuests(input({ logs: mobility('2026-11-30', 3) }));
    expect(q).toEqual([
      {
        pathId: 'stay-flexible',
        stepId: 'three-days',
        index: 2,
        total: 3,
        refresher: false,
        thisWeek: { done: 1, target: 3 },
        weeksMet: 0,
        weeks: 1,
      },
    ]);
  });

  it('has no quest without an active path and none for a finished one', () => {
    expect(pathQuests(input({ enrollments: [] }))).toEqual([]);
    const logs = finished;
    expect(pathQuests(input({ logs, today: '2026-12-20' }))).toEqual([]);
  });

  it('turns a started refresher into a quest until it is met again, then drops it', () => {
    const logs = finished;
    const started = enrollment({ refresher: { stepId: 'five-days-two-weeks', startedOn: '2026-12-21' } });
    const quests = pathQuests(input({ logs, enrollments: [started], today: '2026-12-23' }));
    expect(quests).toMatchObject([{ stepId: 'five-days-two-weeks', refresher: true, index: 3 }]);
    const again = [...logs, ...mobility('2026-12-21', 5), ...mobility('2026-12-28', 5)];
    expect(pathQuests(input({ logs: again, enrollments: [started], today: '2027-01-05' }))).toEqual([]);
  });

  it('lists one long and one micro quest, long first, and ignores other weeks’ data', () => {
    const micro = enrollment({ id: 'm', pathId: 'active-breaks' });
    const q = pathQuests(input({ enrollments: [micro, enrollment()], logs: mobility('2026-11-23', 5) }));
    expect(q.map((x) => x.pathId)).toEqual(['stay-flexible', 'active-breaks']);
    expect(q[0]!.thisWeek).toEqual({ done: 0, target: 2 });
  });
});
