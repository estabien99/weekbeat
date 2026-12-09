import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB } from './db.ts';
import { addRecordedLogs, correctLog, correctable, removeLog, removeRecordedLogs } from './logs.ts';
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

describe('recorded logs (device or app)', () => {
  const garmin = (over: Partial<LoggedActivity>) =>
    log({ source: 'garmin', sourceRef: 'intervals:a1', device: 'Edge 530', ...over });

  it('adds recordings once, merged with a check-in of the same session', async () => {
    await addLog(db, log({ id: 'visit', source: 'checkin:wellpass', placeId: 'gym', start: '2026-11-16T18:05' }));
    expect(
      await addRecordedLogs(db, [
        garmin({ id: 'g1' }),
        garmin({ id: 'g2', sourceRef: 'intervals:a2', start: '2026-11-18T07:00' }),
      ]),
    ).toBe(2);
    // The same activities again (a second sync) add nothing.
    expect(await addRecordedLogs(db, [garmin({ id: 'g3' }), garmin({ id: 'g4', sourceRef: 'intervals:a2' })])).toBe(0);
    const all = await db.loggedActivities.toArray();
    expect(all.map((l) => l.id).sort()).toEqual(['g1', 'g2', 'visit']);
    const sessions = mergedSessions(all);
    expect(sessions).toHaveLength(2);
    const combo = sessions.find((s) => s.primary.id === 'visit')!;
    expect(combo.logs.map((l) => l.id)).toEqual(['visit', 'g1']);
    expect(combo.combo).toBe(true);
    // Another person's activity with the same id is theirs, not a duplicate.
    expect(await addRecordedLogs(db, [garmin({ id: 'g5', profileId: 'q' })])).toBe(1);
  });

  it('never takes a log made in Weekbeat this way', async () => {
    await expect(addRecordedLogs(db, [log({ source: 'manual' })])).rejects.toThrow(/recordings/);
    expect(await db.loggedActivities.count()).toBe(0);
  });

  it('adds a recording without a reference every time', async () => {
    expect(await addRecordedLogs(db, [garmin({ sourceRef: undefined })])).toBe(1);
  });

  it('removes the recordings of one source and merges the rest again', async () => {
    const planned = (id: string, start: string) => ({
      id,
      profileId: 'p',
      activityTypeId: 'jogging',
      start,
      durationMin: 30,
      why: { de: '', en: '' },
      status: 'proposed' as const,
    });
    await acceptSessions(db, [planned('ps', '2026-11-16T18:00'), planned('ps2', '2026-11-20T07:00')]);
    await addRecordedLogs(db, [garmin({ id: 'g1', plannedSessionId: 'ps' })]);
    await addLog(db, log({ id: 'visit', source: 'checkin:wellpass', placeId: 'gym', start: '2026-11-16T18:05' }));
    await addRecordedLogs(db, [
      garmin({ id: 'g2', sourceRef: 'intervals:a2', start: '2026-11-20T07:00', plannedSessionId: 'ps2' }),
    ]);
    await db.plannedSessions.bulkUpdate([
      { key: 'ps', changes: { status: 'done' } },
      { key: 'ps2', changes: { status: 'done' } },
    ]);
    await addRecordedLogs(db, [
      log({ id: 'other', source: 'healthconnect', sourceRef: 'hc:1', start: '2026-11-21T07:00' }),
    ]);
    await addRecordedLogs(db, [garmin({ id: 'q1', profileId: 'q' })]);

    expect(await removeRecordedLogs(db, 'p', 'intervals:')).toBe(2);
    const left = await db.loggedActivities.toArray();
    expect(left.map((l) => l.id).sort()).toEqual(['other', 'q1', 'visit']);
    const visit = left.find((l) => l.id === 'visit')!;
    expect(visit.mergedIntoId).toBeUndefined();
    // The check-in took over the plan link when they merged, so that session still happened.
    expect(visit.plannedSessionId).toBe('ps');
    expect((await db.plannedSessions.get('ps'))!.status).toBe('done');
    // The other session lost its only log: it did not happen after all.
    expect((await db.plannedSessions.get('ps2'))!.status).toBe('missed');
    await expect(removeRecordedLogs(db, 'p', '')).rejects.toThrow();
  });
});
