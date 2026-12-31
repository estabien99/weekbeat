import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHousehold, pathById, type PlannedSession, type Profile } from '../core/index.ts';
import { db } from './db.ts';
import { plugIn, type Pluggable } from './plugIn.ts';
import type { PathWorld } from './practiceData.ts';
import {
  activitiesFor,
  coverOfSession,
  ofRoutine,
  routineWaits,
  runningRoutine,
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
      routineWaits(await world(), await me(), runningRoutine(await world(), await me(), today)!);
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
    expect(coverOfSession(running, { hobbies: [] }, saved[0]!)?.kind).toBe('routine');
    expect(coverOfSession(running, { hobbies: ['stretching'] }, saved[0]!)?.kind).toBe('sport');
    await undo();
    expect(await db.plannedSessions.count()).toBe(0);
  });
});
