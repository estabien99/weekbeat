import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession } from '../core/index.ts';
import { coachQuestion, usualMinutes } from './coachDone.ts';

const plan = (id: string, start: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p',
  activityTypeId: 'bodyweight-vigorous',
  start,
  durationMin: 30,
  why: { de: '', en: '' },
  status: 'accepted',
  programmeId: 'coach',
  ...over,
});
const log = (id: string, start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p',
  activityTypeId: 'weight-training',
  start,
  durationMin: 40,
  source: 'garmin',
  ...over,
});
// Monday 21 Dec 2026, 09:00 local time.
const now = new Date(2026, 11, 21, 9, 0);

describe('coachQuestion', () => {
  it('asks about the latest Freeletics session that is over, also across the week change', () => {
    const planned = [
      plan('fri', '2026-12-18T18:00'),
      plan('sat', '2026-12-19T18:00'),
      plan('sun', '2026-12-20T18:00'),
      plan('later', '2026-12-21T08:45'),
    ];
    expect(coachQuestion(planned, [], now)?.session.id).toBe('sun');
    expect(coachQuestion([planned[1]!, planned[3]!], [], now)?.session.id).toBe('sat');
    // Three days ago is too long ago to ask, and a session still running is not over.
    expect(coachQuestion([planned[0]!, planned[3]!], [], now)).toBeUndefined();
  });

  it('never asks about answered sessions, workouts of Weekbeat or other activities', () => {
    const at = '2026-12-20T18:00';
    const planned = [
      plan('a', at, { status: 'done' }),
      plan('b', at, { status: 'missed' }),
      plan('c', at, { workout: { templateId: 't', exerciseIds: ['x'] } as PlannedSession['workout'] }),
      plan('d', at, { programmeId: undefined }),
      plan('e', at, { status: 'proposed' }),
    ];
    expect(coachQuestion(planned, [], now)).toBeUndefined();
  });

  it('starts from the planned length, then from the middle of the last five', () => {
    const open = plan('open', '2026-12-20T18:00');
    expect(coachQuestion([open], [], now)?.minutes).toBe(30);
    const days = ['01', '03', '05', '07', '09', '11'];
    const planned = days.map((d) => plan(d, `2026-12-${d}T18:00`, { status: 'done' }));
    const logs = days.map((d, i) =>
      log(d, `2026-12-${d}T18:00`, {
        source: 'manual',
        plannedSessionId: d,
        durationMin: [500, 20, 25, 35, 45, 50][i]!,
      }),
    );
    expect(coachQuestion([open, ...planned], logs, now)?.minutes).toBe(35);
  });

  it('counts what the device measured, not what was tapped, and no other sessions', () => {
    const logs = [
      log('tap', '2026-12-10T18:00', { source: 'manual', plannedSessionId: 's', durationMin: 30 }),
      log('watch', '2026-12-10T18:05', { mergedIntoId: 'tap', durationMin: 42 }),
      log('ride', '2026-12-11T18:00', { activityTypeId: 'mtb', durationMin: 120 }),
    ];
    expect(usualMinutes([plan('s', '2026-12-10T18:00', { status: 'done' })], logs)).toBe(42);
    expect(usualMinutes([], logs)).toBeUndefined();
  });

  it('offers a strength recording of the same day that belongs to no other session', () => {
    const s = plan('s', '2026-12-20T18:00');
    const rec = (logs: LoggedActivity[]) => coachQuestion([s], logs, now)?.recording?.id;
    expect(rec([log('g', '2026-12-20T20:15')])).toBe('g');
    expect(rec([log('long', '2026-12-20T08:00', { durationMin: 90 }), log('near', '2026-12-20T18:10')])).toBe('near');
    expect(rec([log('g', '2026-12-19T18:00')])).toBeUndefined();
    expect(rec([log('ride', '2026-12-20T18:00', { activityTypeId: 'mtb' })])).toBeUndefined();
    expect(rec([log('m', '2026-12-20T18:00', { source: 'manual' })])).toBeUndefined();
    expect(rec([log('g', '2026-12-20T20:15', { plannedSessionId: 'other' })])).toBeUndefined();
  });
});
