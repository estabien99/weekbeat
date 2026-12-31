import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../model/types.ts';
import { extraIdeas, gapIdeas, startsOn } from './extras.ts';
import { home, input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import type { PlanInput } from './types.ts';

const now = '2026-11-25T20:00'; // Wednesday
const session = (activityTypeId: string, on: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: `${activityTypeId}-${on}`,
  profileId: 'p-a',
  activityTypeId,
  start: `${on}T18:00`,
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
/** Two sessions today and one tomorrow reach the goal of three; Friday to Sunday are empty. */
const full = (over: Partial<PlanInput> = {}, own: object = {}) =>
  input({
    profiles: [profile({ hobbies: ['bouldering', 'bodyweight-vigorous', 'stretching'], ...own })],
    programmes: [],
    places: [home],
    anchors: [
      session('bouldering', '2026-11-25', { status: 'done' }),
      session('bodyweight-vigorous', '2026-11-25', { status: 'done', start: '2026-11-25T19:00' }),
      session('bodyweight-vigorous', '2026-11-26'),
    ],
    ...over,
  });
const ideas = (i: PlanInput) => extraIdeas(i, { profileId: 'p-a', now });
const text = (i: PlanInput) => ideas(i).map((s) => `${s.start.slice(0, 10)} ${s.activityTypeId}`);

describe('ideas for free days, only when asked (#332)', () => {
  it('starts with what is on the list and not in the week, although the goal is reached', () => {
    expect(planWeek({ ...full(), notBefore: now }).proposals).toEqual([]);
    expect(text(full())[0]).toBe('2026-11-27 stretching');
    expect(ideas(full())[0]!.why.de).toContain('noch nicht dabei');
  });

  it('gives two at most, each on its own free day and never the same thing twice', () => {
    const all = ideas(full({}, { hobbies: ['yoga', 'stretching', 'pilates', 'jogging'] }));
    expect(all).toHaveLength(2);
    expect(new Set(all.map((s) => s.start.slice(0, 10))).size).toBe(2);
    expect(new Set(all.map((s) => s.activityTypeId)).size).toBe(2);
    expect(all.every((s) => s.start > '2026-11-27' && s.status === 'proposed')).toBe(true);
  });

  it('works without usual times, and keeps rest days, a pause and the weekly maximum', () => {
    expect(ideas(full({ availability: [] })).length).toBeGreaterThan(0);
    expect(text(full({}, { restDays: ['2026-11-27'] })).some((x) => x.startsWith('2026-11-27'))).toBe(false);
    expect(ideas(full({}, { pausedUntil: '2026-11-29' }))).toEqual([]);
    expect(ideas(full({}, { game: { enabled: true, weeklyMaxSessions: 3 } }))).toEqual([]);
    expect(extraIdeas(full(), { profileId: 'nobody', now })).toEqual([]);
  });

  it('knows a length for what was never done, also when Weekbeat picks the lengths', () => {
    const [first] = ideas(full({}, { preferredSessionMin: undefined }));
    expect([first?.activityTypeId, first?.durationMin]).toEqual(['stretching', 30]);
  });

  it('leaves a weekday alone when its evening is taken', () => {
    const busy = [{ start: '2026-11-27T17:00', end: '2026-11-27T22:00', source: 'ics' }];
    const booked = full({ availability: [{ id: 'av-a', profileId: 'p-a', windows: [], busy }] });
    expect(ideas(booked).length).toBeGreaterThan(0);
    expect(text(booked).some((x) => x.startsWith('2026-11-27'))).toBe(false);
  });

  it('is the same for the same week', () => expect(ideas(full())).toEqual(ideas(full())));

  it('also tries daylight on a weekend', () => {
    const on = (date: string) => startsOn(full({ availability: [] }), { profileId: 'p-a', date, now });
    expect(on('2026-11-27')).toEqual(['18:00']);
    expect(on('2026-11-28')).toEqual(['18:00', '11:00']);
    const daylight = ['27', '28', '29'].map((d) => ({ date: `2026-11-${d}`, sunrise: '07:50', sunset: '16:20' }));
    expect(text(full({ availability: [], daylight }, { hobbies: ['mtb'] }))).toContain('2026-11-28 mtb');
  });
});

describe('what brings a missing part of the goal (#339)', () => {
  const strength = { id: 'strength' as const, target: 1 };
  const aim = { id: 'aim', kind: 'fitter' as const, since: '2026-11-16' };
  const open = (own: object = {}, over: Partial<PlanInput> = {}) =>
    input({
      profiles: [profile({ hobbies: ['jogging', 'bodyweight-moderate'], aim, ...own })],
      programmes: [],
      places: [home],
      anchors: [session('jogging', '2026-11-25', { status: 'done' })],
      ...over,
    });
  const gap = (i: PlanInput) => gapIdeas(i, { profileId: 'p-a', now, part: strength });

  it('offers only what serves the part, on free days from now on, a few to look through', () => {
    const all = gap(open());
    expect(all.length).toBeGreaterThan(1);
    expect(all.length).toBeLessThanOrEqual(6);
    for (const s of all) {
      expect(['bodyweight-moderate', 'bodyweight-vigorous', 'weight-training', 'yoga', 'pilates']).toContain(
        s.activityTypeId,
      );
      expect(s.start > now && s.start.slice(0, 10) !== '2026-11-25').toBe(true);
      expect(s.status).toBe('proposed');
    }
    expect(new Set(all.map((s) => `${s.start.slice(0, 10)} ${s.activityTypeId}`)).size).toBe(all.length);
  });

  it('starts with what the plan proposes for the part', () => {
    const planned = planWeek({ ...open(), notBefore: now }).proposals.find((p) =>
      p.session.activityTypeId.startsWith('bodyweight'),
    );
    expect(planned).toBeDefined();
    expect(gap(open())[0]).toEqual(planned!.session);
  });

  it('works without usual times, and keeps rest days and the weekly maximum', () => {
    expect(gap(open({}, { availability: [] })).length).toBeGreaterThan(0);
    const restDays = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
    expect(gap(open({ restDays }))).toEqual([]);
    expect(gap(open({ game: { enabled: true, weeklyMaxSessions: 1 } }))).toEqual([]);
    expect(gapIdeas(open(), { profileId: 'nobody', now, part: strength })).toEqual([]);
  });
});
