import { describe, expect, it } from 'vitest';
import { healthChecked, healthCleared, pauseEnded, pauseUntil, type PlannedSession } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { restingCheck } from './resting.ts';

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
// Monday to Sunday: 23.11.2026 to 29.11.2026.
const WEEK = [23, 24, 25, 26, 27, 28, 29].map((d) => session(`2026-11-${d}`));
const days = (p: Parameters<typeof restingCheck>[0], today: string) =>
  WEEK.filter(restingCheck(p, today)).map((s) => Number(s.start.slice(8, 10)));

describe('sessions on days the plan rests', () => {
  const p = profile();
  const paused = { ...p, ...pauseUntil(p, '2026-11-24', '2026-11-27') };

  it('hides open sessions from the start of the pause to its last day', () => {
    expect(days(p, '2026-11-24')).toEqual([]);
    expect(days(paused, '2026-11-24')).toEqual([24, 25, 26, 27]);
  });

  it('has what is still to come back when the pause ends early', () => {
    expect(days({ ...paused, ...pauseEnded(paused, '2026-11-26') }, '2026-11-26')).toEqual([24, 25]);
  });

  it('works for a health hold and the go-ahead after it', () => {
    const held = { ...p, ...healthChecked(p, '2026-11-25', true) };
    expect(days(held, '2026-11-25')).toEqual([25, 26, 27, 28, 29]);
    expect(days({ ...held, ...healthCleared(held, '2026-11-27') }, '2026-11-27')).toEqual([25, 26]);
  });

  it('keeps booked classes, what is done, and other people’s sessions', () => {
    const rests = restingCheck(paused, '2026-11-24');
    expect(rests(session('2026-11-25', { booking: {} }))).toBe(false);
    expect(rests(session('2026-11-25', { meet: { with: 'Alex' } }))).toBe(false);
    expect(rests(session('2026-11-25', { meet: { asked: true } }))).toBe(true);
    expect(rests(session('2026-11-25', { status: 'done' }))).toBe(false);
    expect(rests(session('2026-11-25', { profileId: 'p-b' }))).toBe(false);
  });
});
