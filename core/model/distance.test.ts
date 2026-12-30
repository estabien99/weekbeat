import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { goalAmount, goalCovers, isMix, roundAmount } from './goals.ts';
import { addRecordedLogs, correctLog } from './logs.ts';
import { distanceOf, mergedSessions } from './merge.ts';
import { createHousehold, setGoals, setStyle } from './repo.ts';
import { completeSession, editSession, logActivity, setSessionLength } from './sessions.ts';
import type { LoggedActivity, PlannedSession, WeeklyGoal } from './types.ts';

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

  it('adds up parts recorded one after the other, not two devices at the same time (#303)', () => {
    const part = (start: string, km: number) => ({ ...recorded(km), start: `2026-11-16T${start}` });
    expect(distanceOf([part('09:00', 10.1), part('10:15', 8.2)])).toBe(18.3);
    expect(distanceOf([part('09:00', 10.1), part('09:05', 10.3)])).toBe(10.3);
    expect(
      distanceOf([
        { ...entry(20), source: 'manual', start: '2026-11-16T09:00' },
        part('09:00', 10.1),
        part('10:15', 8.2),
      ]),
    ).toBe(20);
    expect(distanceOf([])).toBeUndefined();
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
    await setStyle(db, id, 'personal', '2026-11-25');
    await logActivity(db, entry(18.5));
    const saved = (await db.profiles.get(id))!;
    expect(saved).toMatchObject({ goals: MIX, style: 'personal' });
    expect(saved.goalHistory).toEqual([{ week: '2026-11-23', before: [{ kind: 'sessions', target: 3 }] }]);
    const file = await exportAll(db);
    await importAll(db, JSON.parse(JSON.stringify(file)));
    expect(await db.profiles.get(id)).toEqual(saved);
    expect((await db.loggedActivities.toArray())[0]?.distanceKm).toBe(18.5);
  });

  it('swaps the band and the one goal when the style changes, and loses neither', async () => {
    const day = '2026-11-25';
    const goals = async () => (await db.profiles.get(id))!.goals;
    const one: WeeklyGoal[] = [{ kind: 'sessions', target: 3 }];
    // No band yet: the goal stays.
    await setStyle(db, id, 'personal', day);
    expect(await goals()).toEqual(one);
    await setGoals(db, id, MIX, day);
    await setStyle(db, id, 'adventure', day);
    expect(await goals()).toEqual(one);
    await setStyle(db, id, 'simple', day);
    expect(await goals()).toEqual(one);
    await setStyle(db, id, 'personal', day);
    expect(await goals()).toEqual(MIX);
  });

  it('refuses no goal, broken goals and two leads', async () => {
    const set = (goals: WeeklyGoal[]) => setGoals(db, id, goals, '2026-11-25');
    await expect(set([])).rejects.toMatchObject({ field: 'goal' });
    await expect(set([{ kind: 'distance', target: 0 }])).rejects.toMatchObject({ field: 'goal' });
    await expect(set(MIX.map((g) => ({ ...g, lead: true as const })))).rejects.toMatchObject({ field: 'goal' });
    await expect(setStyle(db, 'nobody', 'simple', '2026-11-25')).rejects.toMatchObject({ field: 'profile' });
    await expect(setGoals(db, 'nobody', MIX, '2026-11-25')).rejects.toMatchObject({ field: 'profile' });
  });
});

describe('the usual round and what was really ridden (#210)', () => {
  let db: WeekbeatDB;
  beforeEach(() => {
    db = new WeekbeatDB('round-test');
  });
  afterEach(() => db.delete());

  it('keeps a usual round and refuses one without kilometres or minutes', async () => {
    const { profile } = await createHousehold(db, 'Zuhause', {
      name: 'Alex',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    const ride = (distanceKm: number, durationMin: number): WeeklyGoal[] => [
      { kind: 'distance', target: 50, activityTypeIds: ['cycling'], usual: { distanceKm, durationMin } },
    ];
    await setGoals(db, profile.id, ride(20, 60), '2026-11-25');
    expect((await db.profiles.get(profile.id))!.goals).toEqual(ride(20, 60));
    for (const [km, min] of [
      [0, 60],
      [20, 0],
      [20, 1.5],
    ] as const)
      await expect(setGoals(db, profile.id, ride(km, min), '2026-11-25')).rejects.toMatchObject({ field: 'usual' });
  });

  it('logs the planned kilometres when it went as planned, none after another length', async () => {
    const { profile } = await createHousehold(db, 'Zuhause', {
      name: 'Alex',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    const ride = (id: string, day: number): PlannedSession => ({
      id,
      profileId: profile.id,
      activityTypeId: 'cycling',
      start: `2026-11-${day}T18:00`,
      durationMin: 60,
      distanceKm: 20,
      why: { de: '', en: '' },
      status: 'accepted',
    });
    await db.plannedSessions.bulkAdd([ride('s1', 24), ride('s2', 25)]);
    await completeSession(db, 's1');
    await completeSession(db, 's2', { durationMin: 30 });
    const kms = (await db.loggedActivities.orderBy('start').toArray()).map((l) => l.distanceKm);
    expect(kms).toEqual([20, undefined]);
  });

  it('keeps the planned kilometres in step with the length, and drops them with the activity', async () => {
    const { profile } = await createHousehold(db, 'Zuhause', {
      name: 'Alex',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    const start = '2026-11-24T18:00';
    const s: PlannedSession = {
      id: 's1',
      profileId: profile.id,
      activityTypeId: 'cycling',
      start,
      durationMin: 60,
      distanceKm: 20,
      why: { de: '', en: '' },
      status: 'accepted',
    };
    await db.plannedSessions.add(s);
    const km = async () => (await db.plannedSessions.get('s1'))!.distanceKm;
    await setSessionLength(db, 's1', 30);
    expect(await km()).toBe(10);
    await editSession(db, 's1', { activityTypeId: 'cycling', start, durationMin: 90 });
    expect(await km()).toBe(30);
    await editSession(db, 's1', { activityTypeId: 'yoga', start, durationMin: 90 });
    expect(await km()).toBeUndefined();
  });
});
