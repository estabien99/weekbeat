import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { distanceOf, mergedSessions, WeekbeatDB, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { answerKey, answerKeys, recordedQuestion, takeRecording } from './recordedQuestion.ts';

const plan = (id: string, start: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p',
  activityTypeId: 'mtb',
  start,
  durationMin: 90,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const rec = (id: string, start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p',
  activityTypeId: 'cycling',
  start,
  durationMin: 80,
  source: 'garmin',
  ...over,
});
// Sunday 20 Dec 2026, 18:00 local time.
const now = new Date(2026, 11, 20, 18, 0);

describe('recordedQuestion', () => {
  it('asks about a ride recorded at another time of the planned day', () => {
    const q = recordedQuestion([plan('sat', '2026-12-19T09:00')], [rec('r', '2026-12-19T14:00')], now)!;
    expect([q.session.id, q.recording.id]).toEqual(['sat', 'r']);
    // A no is final for this pair, another recording may still be it.
    const no = new Set([answerKey(q)]);
    expect(recordedQuestion([q.session], [q.recording], now, no)).toBeUndefined();
    expect(recordedQuestion([q.session], [q.recording, rec('r2', '2026-12-19T16:00')], now, no)?.recording.id).toBe(
      'r2',
    );
  });

  it('asks about something logged by hand too (#288)', () => {
    const log = rec('r', '2026-12-19T14:00', { source: 'manual' });
    expect(recordedQuestion([plan('sat', '2026-12-19T09:00')], [log], now)?.recording.id).toBe('r');
  });

  it('does not ask about other days, other sports, taps, taken recordings, old or answered sessions', () => {
    const s = plan('sat', '2026-12-19T09:00');
    const none = (sessions: PlannedSession[], logs: LoggedActivity[]) =>
      expect(recordedQuestion(sessions, logs, now)).toBeUndefined();
    none([s], [rec('r', '2026-12-18T14:00')]);
    none([s], [rec('r', '2026-12-19T14:00', { activityTypeId: 'yoga' })]);
    none([s], [rec('r', '2026-12-19T14:00', { source: 'checkin:wellpass' })]);
    none([s], [rec('r', '2026-12-19T14:00', { source: 'manual', plannedSessionId: 'sat' })]);
    none([s], [rec('r', '2026-12-19T14:00', { source: 'manual', micro: true })]);
    none([s], [rec('r', '2026-12-19T14:00', { plannedSessionId: 'other' })]);
    none([{ ...s, status: 'done' }], [rec('r', '2026-12-19T14:00')]);
    none([{ ...s, coachId: 'freeletics-coach' }], [rec('r', '2026-12-19T14:00')]);
    none([plan('old', '2026-12-16T09:00')], [rec('r', '2026-12-16T14:00')]);
  });
});

describe('takeRecording', () => {
  it('ticks the session off as one outing, with the kilometres that were covered', async () => {
    const db = new WeekbeatDB('take');
    const session = plan('sat', '2026-12-19T09:00', { durationMin: 80, distanceKm: 25 });
    const recording = rec('r', '2026-12-19T14:00', { source: 'manual', distanceKm: 18 });
    await db.plannedSessions.add(session);
    await db.loggedActivities.add(recording);
    await takeRecording(db, { session, parts: [recording] });
    expect((await db.plannedSessions.get('sat'))!.status).toBe('done');
    const all = mergedSessions(await db.loggedActivities.toArray());
    expect(all).toHaveLength(1);
    expect(all[0]!.logs.map((l) => l.distanceKm)).toEqual(all[0]!.logs.map(() => 18));
    expect(recordedQuestion([session], await db.loggedActivities.toArray(), now)).toBeUndefined();
  });

  it('takes every part a watch recorded, with one question (#303)', async () => {
    const db = new WeekbeatDB('parts');
    const session = plan('s', '2026-12-19T18:00', { activityTypeId: 'bouldering' });
    const climb = { activityTypeId: 'sport-climbing', durationMin: 20 };
    const logs = [
      rec('b', '2026-12-19T14:30', { ...climb, durationMin: 25 }),
      rec('a', '2026-12-19T14:00', climb),
      rec('c', '2026-12-19T15:10', climb),
      // Hours before, another sport, and one made during another planned session.
      rec('early', '2026-12-19T09:00', climb),
      rec('yoga', '2026-12-19T15:35', { activityTypeId: 'yoga' }),
      rec('other', '2026-12-19T16:00', climb),
    ];
    const other = plan('o', '2026-12-19T16:00', { activityTypeId: 'sport-climbing', status: 'done', durationMin: 30 });
    const q = recordedQuestion([session, other], logs, now)!;
    expect(q.recording.id).toBe('b');
    expect(q.parts.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    // A no is about all of them.
    expect(recordedQuestion([session, other], logs, now, new Set(answerKeys(q)))?.recording.id).toBe('early');

    await db.plannedSessions.bulkAdd([session, other]);
    await db.loggedActivities.bulkAdd(logs);
    await takeRecording(db, q);
    const taken = mergedSessions(await db.loggedActivities.toArray()).find((m) =>
      m.logs.some((l) => l.plannedSessionId === 's'),
    )!;
    expect(taken.logs.map((l) => l.id)).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    expect(taken.logs).toHaveLength(4);
    expect(taken.primary).toMatchObject({ start: '2026-12-19T14:00', durationMin: 90, activityTypeId: 'bouldering' });
  });

  it('joins a later recording with a session that was only ticked off, and counts it once (#365)', async () => {
    const db = new WeekbeatDB('ticked');
    const s = plan('s', '2026-12-20T12:00', { activityTypeId: 'amrap', durationMin: 20, status: 'done' });
    const tick = rec('t', s.start, { ...{ activityTypeId: 'amrap', source: 'manual' }, durationMin: 20 });
    const own = { ...tick, plannedSessionId: 's' };
    const hiit = rec('w', '2026-12-20T15:23', { activityTypeId: 'hiit', durationMin: 20 });
    const q = recordedQuestion([s], [own, hiit], now)!;
    expect([q.ticked?.id, q.recording.id]).toEqual(['t', 'w']);
    // Told once already, told by hand, a real visit, recorded already, or a second entry by hand: nothing to ask.
    const none = (logs: LoggedActivity[], no?: Set<string>) =>
      expect(recordedQuestion([s], logs, now, no)).toBeUndefined();
    none([own, hiit], new Set(answerKeys(q)));
    none([{ ...own, start: '2026-12-20T11:40' }, hiit]);
    none([{ ...own, placeId: 'gym' }, hiit]);
    none([own, { ...hiit, id: 'x', start: s.start, mergedIntoId: 't' }, hiit]);
    none([own, { ...hiit, source: 'manual' }]);

    await db.plannedSessions.add(s);
    await db.loggedActivities.bulkAdd([own, hiit]);
    await takeRecording(db, q);
    const all = mergedSessions(await db.loggedActivities.toArray());
    expect(all).toHaveLength(1);
    expect(all[0]!.logs.map((l) => l.id).sort()).toEqual(['t', 'w']);
    expect(all[0]!.primary).toMatchObject({ start: '2026-12-20T15:23', plannedSessionId: 's' });
    expect((await db.plannedSessions.get('s'))!.status).toBe('done');
  });

  it('asks about strength recorded for an interval workout', () => {
    const s = plan('s', '2026-12-20T12:00', { activityTypeId: 'amrap' });
    const strength = rec('w', '2026-12-20T15:23', { activityTypeId: 'weight-training' });
    expect(recordedQuestion([s], [strength], now)?.recording.id).toBe('w');
  });

  it('adds the kilometres of the parts up once', async () => {
    const db = new WeekbeatDB('parts-km');
    const session = plan('ride', '2026-12-19T09:00');
    const logs = [
      rec('a', '2026-12-19T14:00', { durationMin: 40, distanceKm: 10 }),
      rec('b', '2026-12-19T15:00', { durationMin: 50, distanceKm: 12 }),
    ];
    await db.plannedSessions.add(session);
    await db.loggedActivities.bulkAdd(logs);
    await takeRecording(db, recordedQuestion([session], logs, now)!);
    const [ride, ...more] = mergedSessions(await db.loggedActivities.toArray());
    expect(more).toEqual([]);
    expect(distanceOf(ride!.logs)).toBe(22);
  });
});
