import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../model/types.ts';
import { MON, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { SHORT_VARIANT_MIN, skipPatterns, skipText } from './skips.ts';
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

describe('skipPatterns', () => {
  it('finds the same activity on the same weekday falling through in 2 of the last 4 weeks', () => {
    const p = skipPatterns([fell(TUE_1), fell(TUE_2, { status: 'skipped' })], 'p-a', MON);
    expect(p).toEqual([{ activityTypeId: 'yoga', day: 1, weeks: 2 }]);
    expect(skipText(p[0]!, activityCatalogue).de).toBe('Yoga am Dienstag fiel in 2 der letzten 4 Wochen aus.');
  });

  it('ignores one week only, moved sessions, other people, other days and older weeks', () => {
    expect(skipPatterns([fell(TUE_1)], 'p-a', MON)).toEqual([]);
    expect(skipPatterns([fell(TUE_1), fell(TUE_2, { status: 'moved' })], 'p-a', MON)).toEqual([]);
    expect(skipPatterns([fell(TUE_1), fell(TUE_2, { profileId: 'p-b' })], 'p-a', MON)).toEqual([]);
    expect(skipPatterns([fell(TUE_1), fell('2026-11-11')], 'p-a', MON)).toEqual([]); // a Wednesday
    expect(skipPatterns([fell(TUE_1), fell(TUE_5)], 'p-a', MON)).toEqual([]);
    expect(skipPatterns([fell(TUE_1), fell(TUE_2), fell(`${MON}`)], 'p-a', '2026-11-16')).toEqual([]); // later weeks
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
    expect(after.durationMin).toBe(Math.min(before.durationMin, SHORT_VARIANT_MIN));
    // The session itself says why, and knows the way back (#230).
    expect(after.why.de).toMatch(/fiel in 2 der letzten 4 Wochen aus\. Darum diesmal nur 15 Minuten\.$/);
    expect(after.why.en).toMatch(/So only 15 minutes this time\.$/);
    expect(plan.proposals[0]!.usual).toMatchObject({ durationMin: before.durationMin, why: before.why });
    expect(plan.notes.filter((n) => n.kind === 'skipped-often').map((n) => n.text.de)).toEqual([
      expect.stringMatching(/kürzere Variante vor \(15 Min\.\)\.$/),
    ]);
  });

  it('plans as before without a pattern (same input, same plan)', () => {
    const anchors = [fell(TUE_1)];
    expect(planWeek(input({ ...base, anchors }))).toEqual(planWeek(input({ ...base, anchors })));
    expect(planWeek(input({ ...base, anchors })).notes.some((n) => n.kind === 'skipped-often')).toBe(false);
  });
});
