import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession } from '../core/index.ts';
import { answerKey, recordedQuestion } from './recordedQuestion.ts';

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

  it('does not ask about other days, other sports, taps, taken recordings, old or answered sessions', () => {
    const s = plan('sat', '2026-12-19T09:00');
    const none = (sessions: PlannedSession[], logs: LoggedActivity[]) =>
      expect(recordedQuestion(sessions, logs, now)).toBeUndefined();
    none([s], [rec('r', '2026-12-18T14:00')]);
    none([s], [rec('r', '2026-12-19T14:00', { activityTypeId: 'yoga' })]);
    none([s], [rec('r', '2026-12-19T14:00', { source: 'manual' })]);
    none([s], [rec('r', '2026-12-19T14:00', { plannedSessionId: 'other' })]);
    none([{ ...s, status: 'done' }], [rec('r', '2026-12-19T14:00')]);
    none([{ ...s, coachId: 'freeletics-coach' }], [rec('r', '2026-12-19T14:00')]);
    none([plan('old', '2026-12-16T09:00')], [rec('r', '2026-12-16T14:00')]);
  });
});
