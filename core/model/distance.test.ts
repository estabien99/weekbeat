import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { goalAmount, goalCovers, isMix, roundAmount } from './goals.ts';
import { addRecordedLogs, correctLog } from './logs.ts';
import { distanceOf, mergedSessions } from './merge.ts';
import { createHousehold, setGoals, setStyle } from './repo.ts';
import { logActivity } from './sessions.ts';
import type { LoggedActivity, WeeklyGoal } from './types.ts';

const ride = { id: 'cycling', category: 'cycling' as const };
const MIX: WeeklyGoal[] = [
  { kind: 'distance', target: 50, categories: ['cycling'], lead: true },
  { kind: 'sessions', target: 2, categories: ['strength'] },
];

describe('goals with kilometres and activities (#210)', () => {
  it('covers by category or by activity', () => {
    expect(goalCovers({}, undefined)).toBe(true);
    expect(goalCovers({ categories: ['cycling'] }, ride)).toBe(true);
    expect(goalCovers({ activityTypeIds: ['yoga'] }, ride)).toBe(false);
    expect(goalCovers({ categories: ['mobility'], activityTypeIds: ['cycling'] }, ride)).toBe(true);
    expect(goalCovers({ categories: ['cycling'] }, undefined)).toBe(false);
  });

  it('adds sessions, minutes or known kilometres', () => {
    const s = { durationMin: 60, distanceKm: 18.2 };
    expect((['sessions', 'minutes', 'distance'] as const).map((kind) => goalAmount({ kind }, s))).toEqual([
      1, 60, 18.2,
    ]);
    expect(goalAmount({ kind: 'distance' }, { durationMin: 60 })).toBe(0);
    expect(roundAmount(8.1 + 8.2)).toBe(16.3);
  });

  it('tells several goals from one for the whole week', () => {
    expect(isMix(MIX)).toBe(true);
    expect(isMix([{ kind: 'sessions', target: 3 }])).toBe(false);
  });
});

describe('kilometres in stored data', () => {
  let db: WeekbeatDB;
  let id: string;
  beforeEach(async () => {
    db = new WeekbeatDB(`distance-${crypto.randomUUID()}`);
    const made = await createHousehold(db, 'Home', {
      name: 'A',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    id = made.profile.id;
  });
  afterEach(() => db.delete());

  const entry = (distanceKm?: number) => ({
    profileId: id,
    activityTypeId: 'cycling',
    start: '2026-11-24T18:00',
    durationMin: 60,
    ...(distanceKm === undefined ? {} : { distanceKm }),
  });
  const recorded = (distanceKm?: number): LoggedActivity => ({
    ...entry(distanceKm),
    id: crypto.randomUUID(),
    source: 'garmin',
    sourceRef: 'intervals:1',
  });

  it('logs, corrects and clears them', async () => {
    const log = await logActivity(db, entry(18.5));
    const change = { activityTypeId: 'cycling', start: log.start, durationMin: 60 };
    await correctLog(db, log.id, { ...change, distanceKm: 20 });
    expect((await db.loggedActivities.get(log.id))?.distanceKm).toBe(20);
    await correctLog(db, log.id, change);
    expect((await db.loggedActivities.get(log.id))?.distanceKm).toBeUndefined();
  });

  it.each([0, -3, Number.NaN, 1001])('refuses %s km', async (km) => {
    await expect(logActivity(db, entry(km))).rejects.toMatchObject({ field: 'distanceKm' });
  });

  it('takes the distance of a merged session from the log that knows it', async () => {
    await logActivity(db, entry());
    await addRecordedLogs(db, [recorded(17.4)]);
    const [session] = mergedSessions(await db.loggedActivities.toArray());
    expect(session!.logs).toHaveLength(2);
    expect(distanceOf(session!.logs)).toBe(17.4);
  });

  it('adds missing kilometres to a recording it already has, once', async () => {
    expect(await addRecordedLogs(db, [recorded()])).toBe(1);
    expect(await addRecordedLogs(db, [recorded(17.4)])).toBe(0);
    await addRecordedLogs(db, [recorded(99)]);
    const logs = await db.loggedActivities.toArray();
    expect(logs.map((l) => l.distanceKm)).toEqual([17.4]);
  });

  it('stores several goals with a style, keeps the old goal for past weeks, and exports all of it', async () => {
    await setGoals(db, id, MIX, '2026-11-25');
    await setStyle(db, id, 'personal');
    await logActivity(db, entry(18.5));
    const saved = (await db.profiles.get(id))!;
    expect(saved).toMatchObject({ goals: MIX, style: 'personal' });
    expect(saved.goalHistory).toEqual([{ week: '2026-11-23', before: [{ kind: 'sessions', target: 3 }] }]);
    const file = await exportAll(db);
    await importAll(db, JSON.parse(JSON.stringify(file)));
    expect(await db.profiles.get(id)).toEqual(saved);
    expect((await db.loggedActivities.toArray())[0]?.distanceKm).toBe(18.5);
  });

  it('refuses no goal, broken goals and two leads', async () => {
    const set = (goals: WeeklyGoal[]) => setGoals(db, id, goals, '2026-11-25');
    await expect(set([])).rejects.toMatchObject({ field: 'goal' });
    await expect(set([{ kind: 'distance', target: 0 }])).rejects.toMatchObject({ field: 'goal' });
    await expect(set(MIX.map((g) => ({ ...g, lead: true as const })))).rejects.toMatchObject({ field: 'goal' });
    await expect(setStyle(db, 'nobody', 'simple')).rejects.toMatchObject({ field: 'profile' });
    await expect(setGoals(db, 'nobody', MIX, '2026-11-25')).rejects.toMatchObject({ field: 'profile' });
  });
});
