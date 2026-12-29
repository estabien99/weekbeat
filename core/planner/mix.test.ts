import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, Profile, WeeklyGoal } from '../model/types.ts';
import { input, profile } from './fixtures.ts';
import { nextRound } from './mix.ts';
import { planWeek } from './plan.ts';

const RIDES: WeeklyGoal = { kind: 'distance', target: 50, activityTypeIds: ['cycling'], lead: true };
const STRENGTH: WeeklyGoal = { kind: 'sessions', target: 2, categories: ['strength'] };
const USUAL = { distanceKm: 25, durationMin: 75 };
const log = (id: string, date: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'cycling',
  start: `${date}T18:00`,
  durationMin: 75,
  source: 'manual',
  ...over,
});
const ALL_DAY = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({ day, from: '16:00', to: '21:00' }));
const plan = (goals: WeeklyGoal[], over: Partial<Parameters<typeof input>[0]> = {}, own: Partial<Profile> = {}) => {
  const p = profile({ goals, hobbies: [], ...own });
  return planWeek(
    input({
      profiles: [p],
      programmes: [],
      anchors: [],
      availability: [{ id: 'a', profileId: 'p-a', windows: ALL_DAY, busy: [] }],
      ...over,
    }),
  );
};
const sessions = (p: ReturnType<typeof plan>): PlannedSession[] => p.proposals.map((x) => x.session);
const of = (p: ReturnType<typeof plan>, id: string) => sessions(p).filter((s) => s.activityTypeId === id);
const km = (xs: PlannedSession[]) => xs.reduce((n, s) => n + (s.distanceKm ?? 0), 0);

describe('several goals side by side (#210)', () => {
  it('plans 50 km of cycling and two strength sessions, one a day', () => {
    const p = plan([{ ...RIDES, usual: USUAL }, STRENGTH]);
    expect(of(p, 'cycling').map((s) => [s.distanceKm, s.durationMin])).toEqual([
      [27.5, 85],
      [22.5, 70],
    ]);
    expect(sessions(p)).toHaveLength(4);
    expect(new Set(sessions(p).map((s) => s.start.slice(0, 10))).size).toBe(4);
    expect(p.notes).toEqual([]);
    expect(of(p, 'cycling').at(-1)!.why.de).toContain('Radfahren: 50 von 50');
  });

  it('takes the person’s own usual ride from their logs, not from what they first entered', () => {
    const logs = [
      log('l1', '2026-11-03', { distanceKm: 16, durationMin: 60 }),
      log('l2', '2026-11-10', { distanceKm: 17, durationMin: 60 }),
      log('l3', '2026-11-17', { distanceKm: 60, durationMin: 240 }),
      log('l4', '2026-11-18', { distanceKm: 1, durationMin: 60, micro: true } as Partial<LoggedActivity>),
    ];
    const rides = of(plan([{ ...RIDES, usual: USUAL }], { logs }), 'cycling');
    expect(rides).toHaveLength(3);
    expect(Math.abs(km(rides) - 50)).toBeLessThan(0.5);
    // One of them is the longer ride (rides.ts), and still shorter than the ride of 60 km.
    const lengths = rides.map((s) => s.distanceKm!).sort((a, b) => a - b);
    expect(lengths[1]).toBeLessThanOrEqual(17 * 1.1);
    expect(lengths[2]).toBeLessThanOrEqual(17 * 1.3);
  });

  it('plans only the kilometres still open, and only counts this week’s', () => {
    const p = plan([{ ...RIDES, usual: USUAL }], {
      logs: [log('old', '2026-11-17', { distanceKm: 25 }), log('l1', '2026-11-23', { distanceKm: 25 })],
      notBefore: '2026-11-24T08:00',
    });
    expect(km(of(p, 'cycling'))).toBe(25);
    expect(sessions(p)).toHaveLength(1);
  });

  it('asks for the usual round instead of making up a pace, and still plans the other goals', () => {
    const p = plan([RIDES, STRENGTH]);
    expect(of(p, 'cycling')).toHaveLength(0);
    expect(sessions(p)).toHaveLength(2);
    expect(p.notes.map((n) => n.kind)).toEqual(['no-distance']);
  });

  it.each([
    ['day-hike', 'sessions', 1],
    ['football', 'sessions', 1],
    ['day-hike', 'distance', 20],
  ] as const)('says that %s (%s) is planned by the person, not that time is missing (#224)', (id, kind, target) => {
    const p = plan([
      { kind, target, activityTypeIds: [id], ...(kind === 'distance' ? { usual: USUAL } : {}) },
      STRENGTH,
    ]);
    expect(of(p, id)).toHaveLength(0);
    expect(p.notes.map((n) => n.kind)).toEqual(['goal-own']);
    expect(p.notes[0]!.text.de).toContain('planst du selbst');
    expect(of(p, 'cycling')).toHaveLength(0);
  });

  it('gives the leading goal the days when not everything fits, and says which one does not', () => {
    const windows = ALL_DAY.filter((w) => w.day === 2 || w.day === 6);
    const over = { availability: [{ id: 'a', profileId: 'p-a', windows, busy: [] }] };
    const rides = plan([STRENGTH, { ...RIDES, usual: USUAL }], over);
    expect(of(rides, 'cycling')).toHaveLength(2);
    expect(rides.notes).toHaveLength(1);
    expect(rides.notes[0]!.text.de).toContain('Krafttraining: 0 von 2 Einheiten');
    const strength = plan(
      [
        { ...STRENGTH, lead: true },
        { kind: 'distance', target: 50, activityTypeIds: ['cycling'], usual: USUAL },
      ],
      over,
    );
    expect(of(strength, 'cycling')).toHaveLength(0);
  });

  it('counts a session with a goal of its own toward the goal for the whole week too', () => {
    const p = plan(
      [
        { kind: 'sessions', target: 3 },
        { kind: 'sessions', target: 1, activityTypeIds: ['yoga'] },
      ],
      {},
      { hobbies: ['cycling'] },
    );
    expect(sessions(p)).toHaveLength(3);
    expect(of(p, 'yoga')).toHaveLength(1);
  });

  it('ends minutes where their goal does', () => {
    const p = plan([{ kind: 'minutes', target: 60, activityTypeIds: ['yoga'] }], {}, { preferredSessionMin: 45 });
    expect(of(p, 'yoga').map((s) => s.durationMin)).toEqual([45, 15]);
  });

  it('plans nothing while the person pauses', () => {
    expect(sessions(plan([{ ...RIDES, usual: USUAL }], {}, { pausedUntil: '2026-12-31' }))).toHaveLength(0);
  });

  it('gives the same plan whatever the order of the logs', () => {
    const logs = [log('l1', '2026-11-03', { distanceKm: 16 }), log('l2', '2026-11-10', { distanceKm: 24 })];
    const goals = [{ ...RIDES }, STRENGTH];
    expect(plan(goals, { logs })).toEqual(plan(goals, { logs: [...logs].reverse() }));
  });
});

describe('the next round', () => {
  const usual = { distanceKm: 20, durationMin: 60 };
  it('shares the open kilometres over as few usual rounds as they need', () => {
    expect(nextRound(50, usual, 300)).toEqual({ distanceKm: 16.7, durationMin: 50 });
    expect(nextRound(42, usual, 300)).toEqual({ distanceKm: 21, durationMin: 65 });
  });
  it('is never less than half a round', () => {
    expect(nextRound(3, usual, 300)).toEqual({ distanceKm: 10, durationMin: 30 });
  });
  it('stays within the longest free time', () => {
    expect(nextRound(40, usual, 45)).toEqual({ distanceKm: 15, durationMin: 45 });
  });
});
