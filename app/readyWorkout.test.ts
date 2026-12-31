import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createHousehold,
  gearOf,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
  type SessionWorkout,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { db } from './db.ts';
import { loadPlanInput } from './planInput.ts';
import { readyWorkout } from './readyWorkout.ts';

const now = '2026-11-19T11:00'; // A Thursday.
let id: string;
const ready = async (minutes: number) =>
  readyWorkout(await loadPlanInput('2026-11-16', now), (await db.profiles.get(id)) as Profile, now, minutes);
const kind = async (minutes: number) => (await ready(minutes))?.offer.session.workout?.templateId;
const own = (start: string, workout: SessionWorkout): PlannedSession => ({
  id: start,
  profileId: id,
  activityTypeId: 'bodyweight-moderate',
  start,
  durationMin: 15,
  status: 'done',
  why: { de: 'x', en: 'x' },
  workout,
});
const hard = (day: string): LoggedActivity => ({
  id: day,
  profileId: id,
  activityTypeId: 'hiit',
  start: `${day}T18:00`,
  durationMin: 20,
  source: 'manual',
});

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const goal = { kind: 'sessions' as const, target: 3 };
  id = (await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'intermediate', goal })).profile.id;
});

describe('a workout for right now (#357)', () => {
  it('fits the minutes, is ready to start and saves nothing', async () => {
    for (const minutes of [10, 15, 20, 30, 45]) {
      const w = await ready(minutes);
      expect(w!.offer.session.durationMin).toBeLessThanOrEqual(minutes);
      expect(w!.offer.session.start).toBe(now);
      expect(w!.offer.session.workout!.exerciseIds).toEqual(w!.exercises.map((e) => e.id));
      expect(w!.exercises.length).toBeGreaterThanOrEqual(3);
      expect(await ready(minutes)).toEqual(w);
    }
    expect(await ready(60)).toBeUndefined();
    expect(await db.plannedSessions.count()).toBe(0);
  });

  it('is another kind than the last one', async () => {
    expect(await kind(15)).toBe('short-three');
    await db.plannedSessions.add(
      own('2026-11-17T18:00', { templateId: 'short-three', exerciseIds: ['prisoner-squat'] }),
    );
    expect(await kind(15)).toBe('emom');
  });

  it('goes against the clock only where the week has room for something hard', async () => {
    expect(await kind(10)).toBe('amrap');
    await db.loggedActivities.add(hard('2026-11-18'));
    expect(await kind(10)).toBe('short-three');
    await db.loggedActivities.clear();
    await db.loggedActivities.bulkAdd([hard('2026-11-16'), hard('2026-11-17')]);
    expect(await kind(10)).toBe('short-three');
  });

  it('uses the gear at home, not on a day away', async () => {
    const [home] = await db.households.toArray();
    await db.households.update(home!.id, { gear: ['kettlebell'] });
    expect(await kind(30)).toBe('full-body-kettlebell');
    await db.profiles.update(id, {
      otherWeeks: [{ week: '2026-11-16', days: [{ day: 4, away: true, windows: [] }] }],
    });
    const away = await ready(30);
    if (away) expect(gearOf(away.offer.session.workout!.exerciseIds, exerciseLibrary)).toEqual([]);
  });
});
