import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { OWN_WHY, WeekbeatDB, type LoggedActivity, type PlannedSession, type Profile } from '../core/index.ts';
import {
  fitKey,
  justEnded,
  notOver,
  plannedThat,
  putIn,
  quickSports,
  tickOff,
  unplannedRecording,
} from './spontaneous.ts';

const plan = (id: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p',
  activityTypeId: 'bouldering',
  start: '2026-11-25T18:00',
  durationMin: 60,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const log = (id: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p',
  activityTypeId: 'bouldering',
  start: '2026-11-25T18:00',
  durationMin: 60,
  source: 'garmin',
  ...over,
});
// Wednesday 25 November 2026, 20:05.
const now = new Date(2026, 10, 25, 20, 5);

describe('quick sports', () => {
  it('shows what the person did on their own lately, then their sports, six at most', () => {
    const hobbies = ['jogging', 'yoga', 'mtb', 'hiking', 'swimming-laps', 'padel', 'tennis'];
    const logs = [
      log('old', { activityTypeId: 'bouldering', start: '2026-10-01T18:00' }),
      log('snack', { activityTypeId: 'dancing', micro: true }),
      log('planned', { activityTypeId: 'pilates', plannedSessionId: 's' }),
    ];
    const own = [
      plan('own', { activityTypeId: 'yoga', why: OWN_WHY }),
      plan('by-weekbeat', { activityTypeId: 'rowing' }),
    ];
    const shown = quickSports({ hobbies }, logs, own);
    expect(shown.slice(0, 3)).toEqual(['yoga', 'bouldering', 'jogging']);
    expect(shown).toHaveLength(6);
  });
});

describe('times', () => {
  it('ended just now, on today', () => {
    expect(justEnded(now, 50)).toBe('2026-11-25T19:15');
    expect(justEnded(new Date(2026, 10, 25, 0, 20), 50)).toBe('2026-11-25T00:00');
  });
  it('does not put something into the past', () => {
    expect(notOver('20:30', now)).toBe('20:30');
    expect(notOver('18:00', now)).toBe('20:15');
    expect(notOver('18:00', new Date(2026, 10, 25, 23, 50))).toBe('23:59');
  });
});

describe('putting it in and out again', () => {
  let db: WeekbeatDB;
  const person = { id: 'p', householdId: 'h', name: '', lang: 'de', goals: [], hobbies: [] } as unknown as Profile;
  beforeEach(async () => {
    db = new WeekbeatDB(`spontaneous-${Math.random()}`);
    await db.profiles.add(person);
  });
  const entry = { activityTypeId: 'bouldering', start: '2026-11-26T18:00', durationMin: 60 };

  it('plans what is ahead and logs what is over', async () => {
    const ahead = await putIn(db, 'p', entry, false);
    const over = await putIn(db, 'p', { ...entry, start: '2026-11-25T18:00' }, true);
    expect((await db.plannedSessions.get(ahead.id))?.status).toBe('accepted');
    expect((await db.loggedActivities.get(over.id))?.source).toBe('manual');
    await ahead.undo();
    await over.undo();
    expect([await db.plannedSessions.count(), await db.loggedActivities.count()]).toEqual([0, 0]);
  });

  it('ticks off what was planned for the day, once, and takes that back', async () => {
    const s = plan('s', { start: '2026-11-25T21:00' });
    await db.plannedSessions.add(s);
    const r = await tickOff(db, s, now);
    expect((await db.plannedSessions.get('s'))?.status).toBe('done');
    expect((await db.loggedActivities.toArray()).map((l) => [l.start, l.plannedSessionId])).toEqual([
      ['2026-11-25T19:05', 's'],
    ]);
    await r.undo();
    expect(await db.plannedSessions.get('s')).toEqual(s);
    expect(await db.loggedActivities.count()).toBe(0);
  });

  it('finds the same sport of a day, not what is done or another day', () => {
    const at = (x: PlannedSession[]) => plannedThat(x, 'bouldering', '2026-11-25')?.id;
    expect(at([plan('a')])).toBe('a');
    expect(at([plan('a', { status: 'done' }), plan('b', { start: '2026-11-26T18:00' })])).toBeUndefined();
    expect(at([plan('a', { activityTypeId: 'yoga' })])).toBeUndefined();
  });
});

describe('a recording nobody planned', () => {
  const find = (logs: LoggedActivity[], answered: string[] = []) =>
    unplannedRecording(logs, '2026-11-23', now, new Set(answered))?.id;
  it('is the latest one from yesterday on', () => {
    expect(find([log('a', { start: '2026-11-24T18:00' }), log('b')])).toBe('b');
    expect(find([log('a', { start: '2026-11-23T18:00' })])).toBeUndefined();
  });
  it('is none when it was planned, typed in too or answered', () => {
    expect(find([log('a', { plannedSessionId: 's' })])).toBeUndefined();
    expect(find([log('a', { source: 'manual' })])).toBeUndefined();
    expect(find([log('a'), log('m', { source: 'manual', mergedIntoId: 'a' })])).toBeUndefined();
    expect(find([log('a')], [fitKey('a')])).toBeUndefined();
  });
});
