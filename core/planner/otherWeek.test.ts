import { describe, expect, it } from 'vitest';
import type { OtherWeek } from '../model/types.ts';
import { gameGoals } from '../model/remix.ts';
import { MON, input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';
import { skipPatterns } from './skips.ts';
import { activityCatalogue } from '../../knowledge/index.ts';

const EVENINGS = ([1, 2, 3, 4] as const).map((day) => ({ day, from: '17:00', to: '21:00' }));
const at = (day: 1 | 2 | 3 | 4 | 5, from: string, to: string) => ({ day, from, to });
const own = (otherWeeks: OtherWeek[], over: object = {}) =>
  profile({ hobbies: ['bouldering', 'mtb', 'yoga'], goals: [{ kind: 'sessions', target: 4 }], otherWeeks, ...over });
const week = (otherWeeks: OtherWeek[], over: object = {}, more: object = {}) =>
  planWeek(
    input({
      profiles: [own(otherWeeks, over)],
      programmes: [],
      anchors: [],
      availability: [{ id: 'a', profileId: 'p-a', windows: EVENINGS, busy: [] }],
      ...more,
    }),
  ).proposals.map((p) => p.session);
const daysOf = (s: { start: string }[]) => s.map((x) => x.start.slice(8, 10));

describe('a week that is different (#230)', () => {
  it('takes the times of the day that is different, and leaves the other days as usual', () => {
    expect(daysOf(week([]))).toEqual(['23', '24', '25', '26']);
    const change = {
      week: MON,
      days: [
        { day: 1 as const, windows: [] },
        { day: 2 as const, windows: [at(2, '06:00', '08:00')] },
        { day: 5 as const, windows: [at(5, '17:00', '20:00')] },
      ],
    };
    const sessions = week([change]);
    expect(daysOf(sessions)).toEqual(['24', '25', '26', '27']);
    expect(Number(sessions[0]!.start.slice(11, 13))).toBeLessThan(8);
    // Another week's change says nothing about this one.
    expect(week([{ ...change, week: '2026-11-30' }])).toEqual(week([]));
  });

  it('suggests only what comes along on a day away', () => {
    const days = ([1, 2, 3, 4] as const).map((day) => ({
      day,
      away: true as const,
      windows: [at(day, '17:00', '21:00')],
    }));
    const sessions = week([{ week: MON, days }]);
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      expect(s.placeId).toBeUndefined();
      expect(['bouldering', 'mtb', 'stationary-bike', 'swimming-laps']).not.toContain(s.activityTypeId);
    }
  });

  it('halves the goal once, for the plan and the game, without longer sessions to make up for it', () => {
    const lighter = { week: MON, lighter: true as const, days: [] };
    const auto = { preferredSessionMin: undefined };
    const [usual, less] = [week([], auto), week([lighter], auto)];
    expect(less).toHaveLength(2);
    expect(Math.max(...less.map((s) => s.durationMin))).toBeLessThanOrEqual(
      Math.max(...usual.map((s) => s.durationMin)),
    );
    expect(gameGoals(own([lighter]), MON)).toEqual([[{ kind: 'sessions', target: 2 }]]);
    const quieter = { remixes: [{ on: '2026-11-18', direction: 'quieter' as const }] };
    expect(gameGoals(own([lighter], quieter), MON)).toEqual([[{ kind: 'sessions', target: 2 }]]);
    expect(gameGoals(own([lighter]), '2026-11-30')).toEqual([[{ kind: 'sessions', target: 4 }]]);
  });

  it('keeps a fixed date only while there is time for it at home', () => {
    const fixedDates = [{ id: 'f', activityTypeId: 'handball', day: 2 as const, time: '19:00', durationMin: 60 }];
    const has = (day: object) =>
      week([{ week: MON, days: [{ day: 2, windows: [], ...day }] }], { fixedDates }).some(
        (s) => s.activityTypeId === 'handball',
      );
    expect(has({ windows: [at(2, '17:00', '21:00')] })).toBe(true);
    expect(has({})).toBe(false);
    expect(has({ windows: [at(2, '06:00', '08:00')] })).toBe(false);
    expect(has({ away: true, windows: [at(2, '17:00', '21:00')] })).toBe(false);
  });

  it('offers no new slot on a day without time', () => {
    const [session] = week([]);
    const days = ([2, 3] as const).map((day) => ({ day, windows: [] }));
    const offers = replan(
      input({
        profiles: [own([{ week: MON, days }])],
        programmes: [],
        anchors: [{ ...session!, status: 'accepted' }],
        availability: [{ id: 'a', profileId: 'p-a', windows: EVENINGS, busy: [] }],
      }),
      { sessionId: session!.id, notBefore: `${MON}T12:00` },
    );
    const slots = offers.flatMap((o) => (o.kind === 'new-slot' ? [o.session] : []));
    expect(slots.length).toBeGreaterThan(0);
    expect(daysOf(slots).every((d) => d === '26')).toBe(true);
  });

  it('without any time says so, instead of asking for a length', () => {
    const days = ([1, 2, 3, 4] as const).map((day) => ({ day, windows: [] }));
    const { proposals, notes } = planWeek(
      input({
        profiles: [own([{ week: MON, days }], { preferredSessionMin: undefined })],
        programmes: [],
        anchors: [],
        availability: [{ id: 'a', profileId: 'p-a', windows: EVENINGS, busy: [] }],
      }),
    );
    expect(proposals).toEqual([]);
    expect(notes.map((n) => n.kind)).toEqual(['goal-short']);
  });

  it('teaches no pattern: what falls out in such a week is no habit', () => {
    const missed = ['2026-11-09', '2026-11-16'].map((d) => ({
      id: d,
      profileId: 'p-a',
      start: `${d}T18:00`,
      activityTypeId: 'yoga',
      durationMin: 60,
      status: 'skipped' as const,
      why: { de: '', en: '' },
    }));
    expect(skipPatterns(missed, own([]), MON, [], activityCatalogue)).toHaveLength(1);
    const change = { week: '2026-11-16', days: [{ day: 1 as const, windows: [] }] };
    expect(skipPatterns(missed, own([change]), MON, [], activityCatalogue)).toEqual([]);
  });
});
