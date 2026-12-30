import { expect, it } from 'vitest';
import { pauseUntil, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { stripNotes, weekSum } from './weekSum.ts';

// Monday 23.11.2026 to Sunday 29.11.2026.
const MONDAY = '2026-11-23';
const TODAY = '2026-11-25';
const session = (day: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: day,
  profileId: 'p-a',
  start: `${day}T18:00`,
  activityTypeId: 'mtb',
  durationMin: 60,
  why: { de: 'Passt.', en: 'Fits.' },
  status: 'accepted',
  ...over,
});
const log = (day: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `log-${day}`,
  profileId: 'p-a',
  activityTypeId: 'mtb',
  start: `${day}T18:00`,
  durationMin: 60,
  source: 'manual',
  ...over,
});
const p = { ...profile(), goals: [{ kind: 'sessions' as const, target: 3 }] };

it('counts what is done and what is still to come, only this week', () => {
  const planned = [
    session('2026-11-22'),
    session('2026-11-23'), // did not happen
    session('2026-11-24'),
    session('2026-11-25'),
    session('2026-11-27'),
    session('2026-11-28', { status: 'proposed' }),
    session('2026-11-29', { profileId: 'p-b' }),
    session('2026-11-30'),
  ];
  const logs = [
    log('2026-11-22'),
    log('2026-11-24', { plannedSessionId: '2026-11-24' }),
    // The same ride from the watch is one session.
    log('2026-11-24', { id: 'watch', start: '2026-11-24T18:03', source: 'garmin', mergedIntoId: 'log-2026-11-24' }),
    log('2026-11-25', { profileId: 'p-b' }),
  ];
  expect(weekSum(p, MONDAY, TODAY, logs, planned)).toEqual({ done: 1, planned: 2, goal: 3 });
});

it("doesn't count today's session twice once it is done, and knows no goal in minutes", () => {
  const minutes = { ...p, goals: [{ kind: 'minutes' as const, target: 150 }] };
  const logs = [log(TODAY, { plannedSessionId: TODAY })];
  expect(weekSum(minutes, MONDAY, TODAY, logs, [session(TODAY)])).toEqual({ done: 1, planned: 0 });
});

it('leaves out what rests in a pause', () => {
  const paused = { ...p, ...pauseUntil(p, TODAY, '2026-11-27') };
  const planned = [session('2026-11-27'), session('2026-11-28')];
  expect(weekSum(paused, MONDAY, TODAY, [], planned).planned).toBe(1);
});

it('shows on the strip what is done and what is still to come', () => {
  const note = (day: number, done: boolean) => ({ day, done, at: 0, instrument: 'bass', kind: 'session' }) as const;
  const track = { weekStart: MONDAY, notes: [note(0, false), note(1, true), note(2, false), note(4, false)] };
  expect(stripNotes(track, TODAY).map((n) => n.day)).toEqual([1, 2, 4]);
});

it('names no goal once the week is over', () => {
  expect(weekSum(p, MONDAY, '2026-11-30', [log(TODAY)], [])).toEqual({ done: 1, planned: 0 });
});
