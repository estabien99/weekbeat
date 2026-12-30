import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { mergedSessions, WeekbeatDB, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { answerKey, recordedQuestion, takeRecording } from './recordedQuestion.ts';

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
    await takeRecording(db, { session, recording });
    expect((await db.plannedSessions.get('sat'))!.status).toBe('done');
    const all = mergedSessions(await db.loggedActivities.toArray());
    expect(all).toHaveLength(1);
    expect(all[0]!.logs.map((l) => l.distanceKm)).toEqual(all[0]!.logs.map(() => 18));
    expect(recordedQuestion([session], await db.loggedActivities.toArray(), now)).toBeUndefined();
  });
});
