import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB } from './db.ts';
import { correctLog, correctable, removeLog } from './logs.ts';
import { addLog, mergedSessions } from './merge.ts';
import { acceptSessions, completeSession } from './sessions.ts';
import type { LoggedActivity } from './types.ts';

const log = (over: Partial<LoggedActivity>): LoggedActivity => ({
  id: crypto.randomUUID(),
  profileId: 'p',
  activityTypeId: 'jogging',
  start: '2026-11-16T18:00',
  durationMin: 30,
  source: 'manual',
  ...over,
});

let db: WeekbeatDB;
beforeEach(() => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('correcting logs', () => {
  it('knows which logs were made in Weekbeat', () => {
    expect(correctable({ source: 'manual' })).toBe(true);
    expect(correctable({ source: 'checkin:wellpass' })).toBe(true);
    expect(correctable({ source: 'garmin' })).toBe(false);
  });

  it('changes activity, time and length of a log', async () => {
    await addLog(db, log({ id: 'a' }));
    await correctLog(db, 'a', { activityTypeId: 'yoga', start: '2026-11-17T07:00', durationMin: 45 });
    expect(await db.loggedActivities.get('a')).toMatchObject({
      activityTypeId: 'yoga',
      start: '2026-11-17T07:00',
      durationMin: 45,
    });
    const bad = { activityTypeId: 'yoga', start: '2026-11-17T07:00', durationMin: 45 };
    await expect(correctLog(db, 'a', { ...bad, start: 'yesterday' })).rejects.toThrow(/YYYY/);
    await expect(correctLog(db, 'a', { ...bad, durationMin: 0 })).rejects.toThrow(/whole number/);
    await expect(correctLog(db, 'a', { ...bad, activityTypeId: '' })).rejects.toThrow(/activity/);
    await expect(correctLog(db, 'nope', bad)).rejects.toThrow(/Unknown log/);
  });

  it('never changes a device recording', async () => {
    await addLog(db, log({ id: 'g', source: 'garmin' }));
    const c = { activityTypeId: 'yoga', start: '2026-11-17T07:00', durationMin: 45 };
    await expect(correctLog(db, 'g', c)).rejects.toThrow(/device/);
    await expect(removeLog(db, 'g')).rejects.toThrow(/device/);
  });

  it('takes a merged session apart when a log moves away, and merges it where it now overlaps', async () => {
    await addLog(db, log({ id: 'a', source: 'checkin:wellpass', placeId: 'gym' }));
    await addLog(db, log({ id: 'b', start: '2026-11-16T18:10' }));
    await addLog(db, log({ id: 'c', start: '2026-11-18T09:00' }));
    expect(mergedSessions(await db.loggedActivities.toArray())).toHaveLength(2);
    // b was logged on the wrong day: it belongs to Wednesday's session.
    await correctLog(db, 'b', { activityTypeId: 'jogging', start: '2026-11-18T09:05', durationMin: 30 });
    const sessions = mergedSessions(await db.loggedActivities.toArray());
    expect(sessions.map((s) => s.logs.map((l) => l.id).sort())).toEqual([['a'], ['b', 'c']]);
  });

  it('removes a log; the rest of its session stays merged', async () => {
    await addLog(db, log({ id: 'a', source: 'checkin:wellpass', placeId: 'gym' }));
    await addLog(db, log({ id: 'b', start: '2026-11-16T18:10' }));
    await addLog(db, log({ id: 'c', start: '2026-11-16T18:20', source: 'garmin' }));
    await removeLog(db, 'a'); // the primary
    const sessions = mergedSessions(await db.loggedActivities.toArray());
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.logs.map((l) => l.id)).toEqual(['b', 'c']);
    await expect(removeLog(db, 'a')).rejects.toThrow(/Unknown log/);
  });

  it('a done session with no log left becomes missed', async () => {
    await acceptSessions(db, [
      {
        id: 's',
        profileId: 'p',
        activityTypeId: 'yoga',
        start: '2026-11-16T18:00',
        durationMin: 30,
        why: { de: 'x', en: 'x' },
        status: 'accepted',
      },
    ]);
    await completeSession(db, 's');
    const [done] = await db.loggedActivities.toArray();
    await removeLog(db, done!.id);
    expect((await db.plannedSessions.get('s'))?.status).toBe('missed');
  });
});
