import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHousehold, pathById, type PlannedSession, type Profile } from '../core/index.ts';
import { db } from './db.ts';
import { plugIn, type Pluggable } from './plugIn.ts';
import { planWeek } from './planTurn.ts';
import type { PathWorld } from './practiceData.ts';
import {
  activitiesFor,
  coverOfSession,
  ofRoutine,
  planStart,
  planWorkouts,
  routineWaits,
  runningAll,
  runningOf,
  runningRoutine,
  suggestPlanDays,
  suggestRoutineDays,
} from './routineDays.ts';

let id: string;
const today = '2026-11-19'; // A Thursday.
const now = `${today}T11:00`;
const me = async () => (await db.profiles.get(id)) as Profile;
const goalOf = (path: string, step = 0) => pathById(path)!.steps[step]!.goal;
const routine = (path: string): Pluggable => ({ id: path, href: '', kind: 'routine', path: pathById(path)! });
const world = async (): Promise<PathWorld> => ({
  logs: await db.loggedActivities.toArray(),
  planned: await db.plannedSessions.toArray(),
  blocks: [],
  enrollments: await db.pathEnrollments.toArray(),
  profiles: [await me()],
  coop: false,
});
const suggest = async (path: string) => suggestRoutineDays(await me(), goalOf(path), await world(), today, now);

async function start(target: number) {
  await Promise.all(db.tables.map((table) => table.clear()));
  const goal = { kind: 'sessions' as const, target };
  id = (await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'beginner', goal })).profile.id;
}
beforeEach(() => start(3));

describe('days for a routine (#345)', () => {
  it('suggests as many days as the step asks for, all of one kind, and saves nothing', async () => {
    const days = await suggest('stay-flexible');
    expect(days).toHaveLength(2);
    expect(new Set(days.map((d) => d.on)).size).toBe(2);
    expect(days.map((d) => d.offer?.session.activityTypeId)).toEqual(['stretching', 'stretching']);
    expect(await db.plannedSessions.count()).toBe(0);
  });

  it('keeps to the weekly goal: one a week where it has room for one', async () => {
    await start(1);
    const days = (await suggest('stay-flexible')).map((d) => d.on);
    expect(days).toEqual(['2026-11-19', '2026-11-23']);
  });

  it('uses days that have a session when no other is left, and never a pause or a rest day', async () => {
    const other = (on: string): PlannedSession => ({
      id: on,
      profileId: id,
      activityTypeId: 'jogging',
      start: `${on}T07:00`,
      durationMin: 30,
      why: { de: '', en: '' },
      status: 'accepted',
    });
    await start(9);
    const week = Array.from({ length: 7 }, (_, i) =>
      new Date(Date.parse(today) + i * 864e5).toISOString().slice(0, 10),
    );
    await db.plannedSessions.bulkPut(week.map(other));
    expect((await suggest('stay-flexible')).length).toBeGreaterThan(0);
    await db.profiles.update(id, { restDays: week });
    expect(await suggest('stay-flexible')).toEqual([]);
    await db.profiles.update(id, { restDays: [] });
    await db.profiles.update(id, { pausedUntil: '2026-12-31' });
    expect(await suggest('stay-flexible')).toEqual([]);
  });

  it('takes the own sports first, and nothing standing for a wheelchair sport', async () => {
    const goal = goalOf('stay-flexible');
    expect(activitiesFor(goal, { hobbies: ['yoga'] })[0]!.id).toBe('yoga');
    expect(activitiesFor(goalOf('active-150'), { hobbies: ['wheeling'] }).map((a) => a.id)).toEqual(['wheeling']);
    expect(activitiesFor({ kind: 'block' }, { hobbies: [] })).toEqual([]);
  });

  it('waits while it has no session, puts them in the week on a yes, and undo takes them back', async () => {
    await plugIn(routine('stay-flexible'), id, today);
    const waits = async () =>
      routineWaits(await world(), await me(), runningRoutine(await world(), await me(), today)!, today);
    expect(await waits()).toBe(true);
    const days = await suggest('stay-flexible');
    await db.pathEnrollments.clear();
    const { undo } = await plugIn(routine('stay-flexible'), id, today, undefined, {
      activityTypeId: 'stretching',
      days,
    });
    const saved = await db.plannedSessions.toArray();
    expect(saved.map((s) => [s.status, s.activityTypeId])).toEqual([
      ['accepted', 'stretching'],
      ['accepted', 'stretching'],
    ]);
    expect(await waits()).toBe(false);
    const running = runningRoutine(await world(), await me(), today);
    expect(ofRoutine(running, saved[0]!)).toBe(true);
    expect(ofRoutine(running, { activityTypeId: 'jogging', start: now })).toBe(false);
    expect(coverOfSession([running!], { hobbies: [] }, saved[0]!)?.kind).toBe('routine');
    expect(coverOfSession([running!], { hobbies: ['stretching'] }, saved[0]!)?.kind).toBe('sport');
    await undo();
    expect(await db.plannedSessions.count()).toBe(0);
  });
});

describe('workout plans over a few weeks (#351)', () => {
  const plan = (path = 'plan-stronger') => planStart(pathById(path)!, today)!;
  const done = (on: string, activityTypeId = 'bodyweight-moderate') =>
    db.loggedActivities.add({
      id: on,
      profileId: id,
      activityTypeId,
      start: `${on}T07:00`,
      durationMin: 20,
      source: 'manual',
    });
  const running = async (on = today) => runningRoutine(await world(), await me(), on, 'plan')!;
  const days = async (turn = plan(), on = today, asked = true) =>
    planWorkouts(
      await me(),
      turn,
      await suggestPlanDays(await me(), turn, await world(), on, `${on}T11:00`, asked),
      on,
      `${on}T11:00`,
    );

  it('puts all days of a plan week into one calendar week, each with its own workout', async () => {
    const found = await days();
    expect(found).toHaveLength(2);
    // Thursday, so there is room before Sunday.
    expect(found.every((d) => d.on >= today && d.on <= '2026-11-22')).toBe(true);
    expect(found.map((d) => [d.plan?.workout.templateId, d.durationMin])).toEqual([
      ['short-three', 15],
      ['short-three', 15],
    ]);
    expect(found[0]!.plan!.workout.exerciseIds).not.toEqual(found[1]!.plan!.workout.exerciseIds);
    // The same again: what is shown is what is planned.
    expect(await days()).toEqual(found);
    // On a Sunday the first week is the next one.
    const later = await days(planStart(pathById('plan-stronger')!, '2026-11-22'), '2026-11-22');
    expect(later).toHaveLength(2);
    expect(later.every((d) => d.on > '2026-11-22')).toBe(true);
  });

  it('never goes above the weekly goal by itself, and with a tap only by the first session', async () => {
    await start(1);
    expect(await days()).toHaveLength(1);
    await done('2026-11-17');
    expect((await days(plan(), today, false)).every((d) => d.on > '2026-11-22')).toBe(true);
    expect((await days(plan(), today, true))[0]!.on <= '2026-11-22').toBe(true);
  });

  it('runs beside a routine, and undo leaves the routine alone', async () => {
    await plugIn(routine('stay-flexible'), id, today);
    const found = await days();
    const { pad, undo } = await plugIn(routine('plan-stronger'), id, today, undefined, {
      activityTypeId: 'bodyweight-moderate',
      days: found,
    });
    expect(pad).toBe('plan');
    expect(runningAll(await world(), await me(), today).map((r) => r.path.id)).toEqual([
      'plan-stronger',
      'stay-flexible',
    ]);
    const saved = await db.plannedSessions.toArray();
    expect(saved.map((s) => s.workout?.templateId)).toEqual(['short-three', 'short-three']);
    expect(saved[0]!.why.en).toContain('Six weeks stronger');
    expect(runningOf(runningAll(await world(), await me(), today), saved[0]!)?.path.id).toBe('plan-stronger');
    await undo();
    expect(await db.plannedSessions.count()).toBe(0);
    expect(runningAll(await world(), await me(), today).map((r) => r.path.id)).toEqual(['stay-flexible']);
  });

  it('is quiet once its week is done, asks before the next one, and that begins on Monday', async () => {
    await plugIn(routine('plan-stronger'), id, '2026-11-16');
    const waits = async (on: string) => routineWaits(await world(), await me(), await running(on), on);
    expect(await waits('2026-11-16')).toBe(true);
    await done('2026-11-16');
    expect(await waits('2026-11-17')).toBe(true);
    await done('2026-11-18');
    expect(await waits('2026-11-19')).toBe(false);
    expect(await waits('2026-11-22')).toBe(true);
    const r = await running('2026-11-22');
    expect([r.turn!.step.id, r.turn!.from, planWeek(r.progress)]).toEqual(['all-of-you', '2026-11-23', 2]);
    // More of the first week does not count for the second.
    await done('2026-11-20');
    expect((await running('2026-11-23')).progress.steps[1]!.thisWeek).toEqual({ done: 0, target: 2 });
  });

  it('a missed week loses nothing, and after the last one it is over', async () => {
    await plugIn(routine('plan-clock'), id, '2026-10-05');
    for (const on of ['2026-10-06', '2026-10-20', '2026-10-22', '2026-10-27', '2026-10-29']) await done(on, 'amrap');
    expect(planWeek((await running('2026-11-02')).progress)).toBe(4);
    for (const on of ['2026-11-10', '2026-11-12']) await done(on, 'emom');
    expect((await running('2026-11-13')).progress.finished).toBe(true);
  });

  it('takes the weights that are at home, and lets the workouts against the clock take turns', async () => {
    const [household] = await db.households.toArray();
    const more = pathById('plan-stronger')!;
    const turn = { path: more, step: more.steps.find((s) => s.id === 'more')!, from: today, since: today };
    expect((await days(turn))[0]!.plan!.workout.templateId).toBe('full-body');
    await db.households.update(household!.id, { gear: ['dumbbell'] });
    expect((await days(turn)).map((d) => [d.plan!.activityTypeId, d.plan!.workout.templateId])).toEqual([
      ['weight-training', 'full-body-dumbbell'],
      ['weight-training', 'full-body-dumbbell'],
    ]);
    const clock = pathById('plan-clock')!;
    const both = await days({ path: clock, step: clock.steps[1]!, from: today, since: today });
    expect(both.map((d) => d.plan!.activityTypeId)).toEqual(['amrap', 'tabata']);
    expect(both[0]!.plan!.workout.reps?.length).toBeGreaterThan(0);
  });

  it('brings runs with walking breaks, three in a week and in their order (#354)', async () => {
    const path = pathById('plan-walk-run')!;
    const three = await days({ path, step: path.steps[3]!, from: today, since: today });
    expect(three.map((d) => [d.plan!.activityTypeId, d.plan!.workout.run, d.plan!.minutes])).toEqual([
      ['jogging', { week: 4, turn: 1 }, 32],
      ['jogging', { week: 4, turn: 2 }, 29],
      ['jogging', { week: 4, turn: 3 }, 32],
    ]);
  });
});
