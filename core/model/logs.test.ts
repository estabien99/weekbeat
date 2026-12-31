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

describe('a session recorded in several parts (#303)', () => {
  const boulder = { id: 's', profileId: 'p', activityTypeId: 'bouldering', start: '2026-11-16T18:00', durationMin: 90 };
  const part = (n: number, time: string, durationMin: number, over: Partial<LoggedActivity> = {}) =>
    log({
      id: `g${n}`,
      source: 'garmin',
      sourceRef: `intervals:${n}`,
      activityTypeId: 'sport-climbing',
      start: `2026-11-16T${time}`,
      durationMin,
      ...over,
    });
  // The first one starts before the planned time.
  const parts = [part(1, '17:55', 20), part(2, '18:25', 25), part(3, '19:00', 28)];
  const sessions = async () => mergedSessions(await db.loggedActivities.toArray());
  const plan = () => acceptSessions(db, [{ ...boulder, why: { de: '', en: '' }, status: 'proposed' }]);
  const one = async () => {
    const all = await sessions();
    expect(all).toHaveLength(1);
    expect(all[0]!.logs).toHaveLength(4);
    // What the person logged counts, not one of the parts.
    expect(all[0]!.primary).toMatchObject({ source: 'manual', activityTypeId: 'bouldering', durationMin: 90 });
  };

  it('is one session when it was ticked off before the recordings came', async () => {
    await plan();
    await completeSession(db, 's');
    expect(await addRecordedLogs(db, parts)).toBe(3);
    await one();
  });

  it('is one session when it is ticked off after them', async () => {
    await plan();
    await addRecordedLogs(db, parts);
    expect(await sessions()).toHaveLength(3);
    await completeSession(db, 's');
    await one();
  });

  it('collects parts that were left alone before, at the next sync, and stays that way', async () => {
    await db.loggedActivities.bulkAdd([
      log({ ...boulder, id: 'own' }),
      { ...parts[0]!, mergedIntoId: 'own' },
      parts[1]!,
      parts[2]!,
    ]);
    expect(await addRecordedLogs(db, parts)).toBe(0);
    await one();
    expect(await addRecordedLogs(db, parts)).toBe(0);
    await one();
  });

  describe('short parts beside the logged time, as on 30 December', () => {
    const at = (n: number, time: string, durationMin: number, activityTypeId = 'sport-climbing') =>
      part(n, time, durationMin, { activityTypeId });
    const climbs = [at(1, '10:34', 14), at(2, '11:05', 3), at(3, '11:17', 1)];
    const planned = { ...boulder, start: '2026-11-16T10:30', durationMin: 45, why: { de: '', en: '' } };
    const gym = at(4, '11:31', 28, 'bodyweight-vigorous');
    const groups = async () => (await sessions()).map((m) => m.logs.map((l) => l.id.slice(0, 2)).sort());

    // The old "Was that your session?" took the time of the longest recording: the log covers only that one.
    it.each([
      ['the planned time', '10:30', 45],
      ['the time of one part', '10:34', 14],
    ])('heals a session logged with %s', async (_, time, durationMin) => {
      await db.plannedSessions.add({ ...planned, status: 'done' });
      const own = { ...boulder, id: 'ow', start: `2026-11-16T${time}`, durationMin, plannedSessionId: 's' };
      await db.loggedActivities.bulkAdd([
        log(own),
        { ...climbs[0]!, mergedIntoId: 'ow' },
        climbs[1]!,
        climbs[2]!,
        gym,
        log({
          ...boulder,
          id: 'fr',
          activityTypeId: 'bodyweight-vigorous',
          start: '2026-11-16T11:30',
          durationMin: 30,
        }),
      ]);
      expect(await addRecordedLogs(db, [...climbs, gym])).toBe(0);
      expect(await groups()).toEqual([
        ['g1', 'g2', 'g3', 'ow'],
        ['fr', 'g4'],
      ]);
      expect((await sessions())[0]!.primary).toMatchObject({ id: 'ow', activityTypeId: 'bouldering' });
      await addRecordedLogs(db, [...climbs, gym]);
      expect(await sessions()).toHaveLength(2);
      // Correcting the session keeps its parts.
      await correctLog(db, 'ow', { activityTypeId: 'bouldering', start: '2026-11-16T10:30', durationMin: 50 });
      expect((await sessions())[0]!.logs).toHaveLength(4);
    });

    it('takes them when it is ticked off after the recordings came', async () => {
      await acceptSessions(db, [{ ...planned, status: 'proposed' }]);
      await addRecordedLogs(db, climbs);
      await completeSession(db, 's');
      expect(await sessions()).toHaveLength(1);
    });

    it('leaves long, later and other recordings, and rides, on their own', async () => {
      await addLog(db, log({ ...boulder, id: 'ow', start: '2026-11-16T10:30', durationMin: 45 }));
      await addLog(db, log({ id: 'ri', activityTypeId: 'mtb', start: '2026-11-16T14:00', durationMin: 90 }));
      await addRecordedLogs(db, [
        at(1, '11:20', 40),
        at(2, '12:30', 3),
        at(3, '11:16', 3, 'yoga'),
        at(4, '15:35', 20, 'mtb'),
      ]);
      expect(await sessions()).toHaveLength(6);
    });
  });

  it('leaves a short recording made during another planned session to that one', async () => {
    await acceptSessions(db, [
      {
        ...boulder,
        id: 'next',
        start: '2026-11-16T19:40',
        durationMin: 30,
        why: { de: '', en: '' },
        status: 'proposed',
      },
    ]);
    await addLog(db, log({ ...boulder, id: 'own' }));
    await addRecordedLogs(db, [part(1, '19:42', 10)]);
    expect(await sessions()).toHaveLength(2);
  });

  it('comes apart again when the own log goes', async () => {
    const own = await addLog(db, log({ ...boulder, id: 'own' }));
    await addRecordedLogs(db, parts);
    await removeLog(db, own.id);
    expect(await sessions()).toHaveLength(3);
  });

  it('leaves a neighbour that only touches the session alone', async () => {
    const run = part(4, '19:28', 40, { activityTypeId: 'jogging' });
    await addRecordedLogs(db, [...parts, run]);
    await addLog(db, log({ ...boulder, id: 'own' }));
    expect((await sessions()).map((m) => m.logs.length)).toEqual([4, 1]);
    await addRecordedLogs(db, [...parts, run]);
    expect((await sessions()).map((m) => m.logs.length)).toEqual([4, 1]);
  });

  it('never joins two sessions the person logged, and puts the recording where most of it is', async () => {
    await addLog(db, log({ ...boulder, id: 'first', durationMin: 60 }));
    await addLog(db, log({ ...boulder, id: 'second', start: '2026-11-16T19:00', durationMin: 60 }));
    await addRecordedLogs(db, [part(1, '18:55', 60)]);
    const all = await sessions();
    expect(all.map((m) => m.logs.map((l) => l.id).sort())).toEqual([['first'], ['g1', 'second']]);
  });

  it('asks about a planned ride recorded in parts instead of ticking it off with one', async () => {
    await acceptSessions(db, [
      { ...boulder, activityTypeId: 'mtb', durationMin: 120, why: { de: '', en: '' }, status: 'proposed' },
    ]);
    const ride = { activityTypeId: 'cycling' };
    await addRecordedLogs(db, [part(1, '18:00', 70, ride), part(2, '19:20', 40, ride)]);
    expect((await db.plannedSessions.get('s'))!.status).toBe('accepted');
  });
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

  it('completes a coach session it overlaps, and only that', async () => {
    const coach = (id: string, day: string, over = {}) => ({
      id,
      profileId: 'p',
      activityTypeId: 'bodyweight-vigorous',
      start: `2026-11-${day}T18:00`,
      durationMin: 30,
      why: { de: '', en: '' },
      status: 'proposed' as const,
      programmeId: 'freeletics',
      ...over,
    });
    await acceptSessions(db, [
      coach('hit', '16'),
      coach('gym', '17', { placeId: 'gym' }),
      coach('jog', '18'),
      coach('own', '19', { programmeId: undefined }),
      coach('early', '20'),
    ]);
    const rec = (n: number, day: string, over = {}) =>
      garmin({ id: `g${n}`, sourceRef: `intervals:${n}`, start: `2026-11-${day}T18:10`, durationMin: 41, ...over });
    const strength = { activityTypeId: 'weight-training' };
    await addRecordedLogs(
      db,
      [
        rec(1, '16', strength),
        rec(2, '17', strength),
        rec(3, '18'),
        rec(4, '19', strength),
        rec(5, '20', { ...strength, start: '2026-11-20T12:00' }),
      ],
      new Set(['weight-training']),
    );
    const status = async (id: string) => (await db.plannedSessions.get(id))!.status;
    expect(await status('hit')).toBe('done');
    expect(await db.loggedActivities.get('g1')).toMatchObject({
      plannedSessionId: 'hit',
      activityTypeId: 'bodyweight-vigorous',
      durationMin: 41,
    });
    for (const id of ['gym', 'jog', 'own', 'early']) expect(await status(id)).toBe('accepted');
    // Tapping "done" as well logs nothing twice; without the recording the session did not happen.
    await completeSession(db, 'hit');
    expect(await db.loggedActivities.count()).toBe(5);
    await removeRecordedLogs(db, 'p', 'intervals:');
    expect(await status('hit')).toBe('missed');
  });

  it('completes a planned ride or run recorded as one, and leaves the unclear ones open', async () => {
    const plan = (id: string, day: string, activityTypeId: string, over = {}) => ({
      id,
      profileId: 'p',
      activityTypeId,
      start: `2026-11-${day}T09:00`,
      durationMin: 90,
      why: { de: '', en: '' },
      status: 'proposed' as const,
      ...over,
    });
    await acceptSessions(db, [
      plan('ride', '16', 'mtb'),
      plan('run', '17', 'jogging'),
      plan('late', '18', 'mtb'),
      plan('other', '19', 'mtb'),
      plan('class', '20', 'jogging', { placeId: 'track' }),
      plan('yoga', '21', 'yoga'),
    ]);
    const rec = (n: number, day: string, activityTypeId: string, time = '09:20') =>
      garmin({
        id: `g${n}`,
        sourceRef: `intervals:${n}`,
        start: `2026-11-${day}T${time}`,
        durationMin: 100,
        activityTypeId,
        distanceKm: 21.5,
      });
    await addRecordedLogs(db, [
      rec(1, '16', 'cycling'),
      rec(2, '17', 'trail-running'),
      rec(3, '18', 'mtb', '15:00'),
      rec(4, '19', 'jogging'),
      rec(5, '20', 'jogging'),
      rec(6, '21', 'yoga'),
    ]);
    const status = async (id: string) => (await db.plannedSessions.get(id))!.status;
    for (const id of ['ride', 'run']) expect(await status(id)).toBe('done');
    // A generic ride counts as the planned one, with what the watch measured.
    expect(await db.loggedActivities.get('g1')).toMatchObject({
      plannedSessionId: 'ride',
      activityTypeId: 'mtb',
      durationMin: 100,
      distanceKm: 21.5,
    });
    // Another time, another sport, a place or no outing: the person says.
    for (const id of ['late', 'other', 'class', 'yoga']) expect(await status(id)).toBe('accepted');
    // Without the recording the ride did not happen.
    await removeRecordedLogs(db, 'p', 'intervals:');
    expect(await status('ride')).toBe('missed');
  });

  it('completes an interval workout that the watch calls HIIT (#365)', async () => {
    const at = { profileId: 'p', start: '2026-11-16T18:00', durationMin: 20 };
    await db.plannedSessions.add({
      ...at,
      id: 's',
      activityTypeId: 'amrap',
      status: 'accepted',
      why: { de: '', en: '' },
    });
    const hiit = { ...at, id: 'w', activityTypeId: 'hiit', start: '2026-11-16T18:03', source: 'garmin' };
    await addRecordedLogs(db, [hiit]);
    expect((await db.plannedSessions.get('s'))?.status).toBe('done');
    expect(await db.loggedActivities.get('w')).toMatchObject({ activityTypeId: 'amrap', plannedSessionId: 's' });
  });

  it('leaves a coach session open when the recording may be another session', async () => {
    const plan = (id: string, start: string, durationMin: number, over = {}) => ({
      id,
      profileId: 'p',
      activityTypeId: 'weight-training',
      start,
      durationMin,
      why: { de: '', en: '' },
      status: 'proposed' as const,
      ...over,
    });
    const coach = { programmeId: 'freeletics' };
    const types = new Set(['weight-training']);
    const rec = (n: number, start: string, durationMin: number) =>
      garmin({ id: `g${n}`, sourceRef: `intervals:${n}`, activityTypeId: 'weight-training', start, durationMin });
    const status = async (id: string) => (await db.plannedSessions.get(id))!.status;
    await acceptSessions(db, [
      // Back to back: the weights are ticked, and their recording runs a minute into the Coach session.
      plan('weights', '2026-11-16T17:00', 60),
      plan('after', '2026-11-16T18:00', 30, coach),
      // Back to back and nothing ticked: the recording covers both.
      plan('first', '2026-11-17T17:00', 60),
      plan('second', '2026-11-17T18:00', 30, coach),
      // Only the last minutes of the planned time.
      plan('late', '2026-11-18T18:00', 30, coach),
    ]);
    await completeSession(db, 'weights');
    await addRecordedLogs(
      db,
      [rec(1, '2026-11-16T17:00', 61), rec(2, '2026-11-17T17:00', 90), rec(3, '2026-11-18T18:20', 30)],
      types,
    );
    for (const id of ['after', 'second', 'late']) expect(await status(id)).toBe('accepted');
    const monday = (await db.loggedActivities.toArray()).filter((l) => l.start.startsWith('2026-11-16'));
    expect(mergedSessions(monday)).toHaveLength(1);
  });

  it('completes a strength day of an own plan, not a day of another sport', async () => {
    const day = (id: string, date: string, activityTypeId: string) => ({
      id,
      profileId: 'p',
      activityTypeId,
      start: `${date}T18:00`,
      durationMin: 40,
      why: { de: '', en: '' },
      status: 'proposed' as const,
      programmeId: 'own-1',
      planDay: { name: id },
    });
    await acceptSessions(db, [
      day('push', '2026-11-16', 'bodyweight-vigorous'),
      day('stretch', '2026-11-17', 'stretching'),
    ]);
    const rec = (n: number, date: string) =>
      garmin({
        id: `g${n}`,
        sourceRef: `intervals:${n}`,
        activityTypeId: 'weight-training',
        start: `${date}T18:05`,
        durationMin: 38,
      });
    await addRecordedLogs(
      db,
      [rec(1, '2026-11-16'), rec(2, '2026-11-17')],
      new Set(['weight-training', 'bodyweight-vigorous']),
    );
    expect((await db.plannedSessions.get('push'))?.status).toBe('done');
    expect((await db.plannedSessions.get('stretch'))?.status).toBe('accepted');
  });

  it('merges with a session answered with the time and length of the recording', async () => {
    const s = { id: 's', profileId: 'p', activityTypeId: 'bodyweight-vigorous', start: '2026-11-16T18:00' };
    await acceptSessions(db, [{ ...s, durationMin: 30, why: { de: '', en: '' }, status: 'proposed' }]);
    await addRecordedLogs(db, [garmin({ id: '0', start: '2026-11-16T20:30', durationMin: 41 })]);
    await expect(completeSession(db, 's', { durationMin: 0 })).rejects.toThrow(/whole number/);
    await expect(completeSession(db, 's', { start: 'late' })).rejects.toThrow(/YYYY/);
    await completeSession(db, 's', { start: '2026-11-16T20:30', durationMin: 41 });
    const [only, ...more] = mergedSessions(await db.loggedActivities.toArray());
    expect(more).toEqual([]);
    expect(only!.primary).toMatchObject({ durationMin: 41, activityTypeId: 'bodyweight-vigorous' });
    expect(await db.plannedSessions.get('s')).toMatchObject({ status: 'done', durationMin: 30 });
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
