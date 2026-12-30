import { describe, expect, it } from 'vitest';
import { mergedSessions, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { asDone, hasSetTime, timeText } from './plannedTime.ts';

const s = (over: Partial<PlannedSession> = {}) => ({
  id: 'plan:p:2026-11-23T17:30:yoga',
  start: '2026-11-23T17:30',
  ...over,
});
const t = ((key: string) => key) as unknown as Parameters<typeof timeText>[1];

describe('the time of a planned session', () => {
  it('is only a part of the day when the planner picked it', () => {
    expect(timeText(s(), t)).toBe('setup.times.parts.evening');
    expect(timeText(s({ id: 'replan:x:2026-11-23T09:00', start: '2026-11-23T09:00' }), t)).toBe(
      'setup.times.parts.morning',
    );
  });

  it('is the clock time when somebody set it', () => {
    expect(timeText(s({ start: '2026-11-23T18:15' }), t)).toBe('18:15');
    expect(timeText(s({ id: 'own' }), t)).toBe('17:30');
    expect(hasSetTime(s({ withProfileIds: ['q'] }))).toBe(true);
    expect(hasSetTime(s({ booking: { bookedOn: '2026-11-20' } as unknown as PlannedSession['booking'] }))).toBe(true);
  });
});

describe('a done session in the week', () => {
  const plan: PlannedSession = {
    id: 'own',
    profileId: 'p',
    activityTypeId: 'bouldering',
    start: '2026-12-30T10:30',
    durationMin: 45,
    status: 'done',
    why: { de: 'Eigene', en: 'Own' },
    effort: 'easy',
  };
  const log = (over: Partial<LoggedActivity>): LoggedActivity => ({
    id: 'l',
    profileId: 'p',
    activityTypeId: 'bouldering',
    start: '2026-12-30T10:30',
    durationMin: 45,
    source: 'manual',
    plannedSessionId: 'own',
    ...over,
  });
  const shown = (s: PlannedSession, l: LoggedActivity) => asDone(s, mergedSessions([l], [s]));

  it('shows the corrected time and day, and leaves the plan as it is', () => {
    expect(shown(plan, log({ start: '2026-12-29T10:20', durationMin: 60 }))).toEqual({
      ...plan,
      start: '2026-12-29T10:20',
      durationMin: 60,
    });
    expect(plan.start).toBe('2026-12-30T10:30');
  });

  it('drops what named the planned activity when another one was done', () => {
    const s = shown(plan, log({ activityTypeId: 'yoga' }));
    expect(s.activityTypeId).toBe('yoga');
    expect(s.effort).toBeUndefined();
  });

  it('keeps the planned time for a device recording, no log or a session not done', () => {
    expect(shown(plan, log({ source: 'garmin', durationMin: 3 }))).toBe(plan);
    expect(asDone(plan, [])).toBe(plan);
    const open: PlannedSession = { ...plan, status: 'accepted' };
    expect(shown(open, log({ durationMin: 60 }))).toBe(open);
  });
});
