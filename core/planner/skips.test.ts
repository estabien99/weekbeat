import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, WeeklyGoal } from '../model/types.ts';
import { MON, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { shortVariant, skipPatterns, skipText } from './skips.ts';
import { dateOfDay } from './time.ts';
import { activityCatalogue } from '../../knowledge/index.ts';

const fell = (date: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: `x-${date}-${over.activityTypeId ?? 'yoga'}-${over.status ?? 'missed'}`,
  profileId: 'p-a',
  activityTypeId: 'yoga',
  start: `${date}T18:00`,
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'missed',
  ...over,
});
// Tuesdays before the planned week (MON = 2026-11-23): date -d 2026-11-17 +%A → Tuesday.
const TUE_1 = '2026-11-17';
const TUE_2 = '2026-11-10';
const TUE_5 = '2026-10-20'; // five weeks back: outside the window

const patterns = (sessions: PlannedSession[], weekStart: string, over = {}, logs: LoggedActivity[] = []) =>
  skipPatterns(sessions, profile(over), weekStart, logs, activityCatalogue);
const log = (id: string, start: string, durationMin: number, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'cycling',
  start,
  durationMin,
  source: 'manual',
  ...over,
});

describe('skipPatterns', () => {
  it('finds the same activity on the same weekday falling through in 2 of the last 4 weeks', () => {
    const p = patterns([fell(TUE_1), fell(TUE_2, { status: 'skipped' })], MON);
    expect(p).toEqual([{ activityTypeId: 'yoga', day: 1, weeks: 2 }]);
    expect(skipText(p[0]!, activityCatalogue).de).toBe('Yoga am Dienstag fiel in 2 der letzten 4 Wochen aus.');
  });

  it('ignores one week only, moved sessions, other people, other days and older weeks', () => {
    expect(patterns([fell(TUE_1)], MON)).toEqual([]);
    expect(patterns([fell(TUE_1), fell(TUE_2, { status: 'moved' })], MON)).toEqual([]);
    expect(patterns([fell(TUE_1), fell(TUE_2, { profileId: 'p-b' })], MON)).toEqual([]);
    expect(patterns([fell(TUE_1), fell('2026-11-11')], MON)).toEqual([]); // a Wednesday
    expect(patterns([fell(TUE_1), fell(TUE_5)], MON)).toEqual([]);
    expect(patterns([fell(TUE_1), fell(TUE_2), fell(`${MON}`)], '2026-11-16')).toEqual([]); // later weeks
  });
});

describe('what does not count as falling through', () => {
  const goals: WeeklyGoal[] = [{ kind: 'distance', target: 50, activityTypeIds: ['cycling'], lead: true }];
  // Sundays: date -d 2026-11-22 +%A → Sunday.
  const SUNDAYS = ['2026-11-22', '2026-11-15'];
  const left = SUNDAYS.map((d) => fell(d, { activityTypeId: 'cycling' }));
  const rides = (km: number) => [
    log('a', '2026-11-17T17:00', 60, { distanceKm: 20 }),
    log('b', '2026-11-21T09:00', 90, { distanceKm: km }),
    log('c', '2026-11-10T17:00', 60, { distanceKm: 20 }),
    log('d', '2026-11-14T09:00', 90, { distanceKm: km }),
  ];

  it('ignores what was left over once the week had reached its goal', () => {
    expect(patterns(left, MON, { goals }, rides(30))).toEqual([]);
    expect(patterns(left, MON, { goals }, rides(29))).toEqual([{ activityTypeId: 'cycling', day: 6, weeks: 2 }]);
  });

  it('goes by the goal the week had, and by one log per merged session', () => {
    const goalHistory = [{ week: MON, before: goals }];
    const now: WeeklyGoal[] = [{ kind: 'distance', target: 100, activityTypeIds: ['cycling'] }];
    expect(patterns(left, MON, { goals: now, goalHistory }, rides(30))).toEqual([]);
    const twice = rides(15).flatMap((l) => [l, { ...l, id: `${l.id}2`, mergedIntoId: l.id }]);
    expect(patterns(left, MON, { goals }, twice)).toHaveLength(1);
  });

  it('ignores days in a pause', () => {
    const pauses = [{ from: '2026-11-14', to: '2026-11-15' }];
    expect(patterns(left, MON, { goals, pauses })).toEqual([]);
  });
});

describe('planning around sessions that fell through', () => {
  const one = profile({ hobbies: ['yoga'], goals: [{ kind: 'sessions', target: 1 }] });
  const base = { profiles: [one], programmes: [], anchors: [], memberships: [], places: [] };

  it('offers another day and says why', () => {
    const before = planWeek(input(base)).proposals[0]!.session;
    const day = new Date(`${before.start.slice(0, 10)}T12:00`).getDay(); // 0 = Sunday
    const dayIndex = (day + 6) % 7;
    const earlier = [7, 14].map((d) => dateOfDay(MON, dayIndex - d));
    const anchors = earlier.map((date) => fell(date, { activityTypeId: before.activityTypeId }));
    const plan = planWeek(input({ ...base, anchors }));
    const after = plan.proposals[0]!.session;
    expect(after.start.slice(0, 10)).not.toBe(before.start.slice(0, 10));
    const note = plan.notes.find((n) => n.kind === 'skipped-often');
    expect(note?.text.de).toMatch(
      /fiel in 2 der letzten 4 Wochen aus\. Diesmal schlägt Weekbeat dafür einen anderen Tag vor\.$/,
    );
    expect(note?.text.en).toMatch(/This time Weekbeat suggests another day for it\.$/);
  });

  it('offers a shorter variant when no other slot is left', () => {
    const availability = [{ id: 'av-a', profileId: 'p-a', windows: [weekday(2, '18:00', '20:00')], busy: [] }];
    const before = planWeek(input({ ...base, availability })).proposals[0]!.session;
    expect(before.start).toBe(`${dateOfDay(MON, 1)}T18:00`);
    const anchors = [TUE_1, TUE_2].map((date) => fell(date, { activityTypeId: before.activityTypeId }));
    const plan = planWeek(input({ ...base, availability, anchors }));
    const after = plan.proposals[0]!.session;
    expect(after.start).toBe(before.start);
    expect(after.durationMin).toBe(shortVariant(before.durationMin));
    // The session itself says why, and knows the way back (#230).
    expect(after.why.de).toMatch(/fiel in 2 der letzten 4 Wochen aus\. Darum diesmal nur \d+ Minuten\.$/);
    expect(after.why.en).toMatch(/So only \d+ minutes this time\.$/);
    expect(plan.proposals[0]!.usual).toMatchObject({ durationMin: before.durationMin, why: before.why });
    expect(plan.notes.filter((n) => n.kind === 'skipped-often').map((n) => n.text.de)).toEqual([
      expect.stringMatching(/kürzere Variante vor\.$/),
    ]);
  });

  it('plans as before without a pattern (same input, same plan)', () => {
    const anchors = [fell(TUE_1)];
    expect(planWeek(input({ ...base, anchors }))).toEqual(planWeek(input({ ...base, anchors })));
    expect(planWeek(input({ ...base, anchors })).notes.some((n) => n.kind === 'skipped-often')).toBe(false);
  });

  it('shortens one session a week, to half its length, and leaves the others as they are', () => {
    const goals: WeeklyGoal[] = [
      {
        kind: 'distance',
        target: 50,
        activityTypeIds: ['cycling'],
        lead: true,
        usual: { distanceKm: 25, durationMin: 80 },
      },
    ];
    const rider = profile({ hobbies: ['cycling'], goals });
    const windows = [weekday(6, '09:00', '12:00'), weekday(7, '09:00', '12:00')];
    const availability = [{ id: 'av-a', profileId: 'p-a', windows, busy: [] }];
    // Both weekend rides fell through twice, in weeks far from the goal.
    const anchors = ['2026-11-21', '2026-11-22', '2026-11-14', '2026-11-15'].map((d) =>
      fell(d, { activityTypeId: 'cycling' }),
    );
    const lengths = planWeek(input({ ...base, profiles: [rider], availability, anchors })).proposals.map(
      (p) => p.session.durationMin,
    );
    // Half of 80; what is left of the 50 km then goes into rides of the usual kind.
    expect([...lengths].sort((a, b) => a - b)).toEqual([40, 60]);
  });
});
