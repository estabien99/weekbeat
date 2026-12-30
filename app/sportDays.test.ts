import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHousehold, type Profile } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import { plugSportOn, sportDay, suggestSportDay } from './sportDays.ts';

let id: string;
const now = '2026-11-18T10:00';
const me = async () => (await db.profiles.get(id)) as Profile;
const sport = (activityId: string) => activityCatalogue.find((a) => a.id === activityId)!;

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const goal = { kind: 'sessions' as const, target: 1 };
  id = (await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'beginner', goal })).profile.id;
});

describe('a sport on days the person picks (#288)', () => {
  it('finds a time on any day, also next week and without usual times, and saves nothing yet', async () => {
    for (const on of ['2026-11-18', '2026-11-20', '2026-11-24']) {
      const day = await sportDay(await me(), 'yoga', on, now);
      expect(day).toMatchObject({ on, goalMet: false });
      expect(day.offer?.session.activityTypeId).toBe('yoga');
      expect(day.durationMin).toBeGreaterThanOrEqual(10);
    }
    expect(await db.plannedSessions.count()).toBe(0);
    expect((await me()).hobbies).toEqual([]);
  });

  it('also takes what the planner has no place for, or never suggests', async () => {
    for (const activityId of ['swimming-laps', 'football']) {
      const day = await sportDay(await me(), activityId, '2026-11-20', now);
      await plugSportOn(sport(activityId), 'normal', await me(), [day]);
    }
    expect((await db.plannedSessions.toArray()).map((s) => s.activityTypeId).sort()).toEqual([
      'football',
      'swimming-laps',
    ]);
  });

  it('lands on the days, says when the goal is met already, and undo leaves everything as it was', async () => {
    const before = await me();
    const days = [await sportDay(before, 'yoga', '2026-11-19', now)];
    const { pad, undo } = await plugSportOn(sport('yoga'), 'more', before, days);
    expect(pad).toBe('sport:yoga');
    expect(await db.plannedSessions.toArray()).toMatchObject([{ status: 'accepted', activityTypeId: 'yoga' }]);
    expect((await sportDay(await me(), 'yoga', '2026-11-21', now)).goalMet).toBe(true);
    await undo();
    expect(await db.plannedSessions.count()).toBe(0);
    const after = await me();
    expect([after.hobbies, after.activityMix ?? []]).toEqual([before.hobbies, before.activityMix ?? []]);
  });

  it('suggests the first free day that suits it, and none when it is planned already (#332)', async () => {
    const days = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'];
    const suggest = async (activityId: string) => suggestSportDay(await me(), activityId, days, now);
    expect((await suggest('yoga'))?.on).toBe('2026-11-18');
    await plugSportOn(sport('yoga'), 'normal', await me(), [(await suggest('yoga'))!]);
    expect(await suggest('yoga')).toBeUndefined();
    await db.profiles.update(id, { restDays: ['2026-11-19'] });
    expect((await suggest('stretching'))?.on).toBe('2026-11-20');
    // Never suggested by Weekbeat: the person picks its day.
    expect(await suggest('football')).toBeUndefined();
  });
});
