import { describe, expect, it } from 'vitest';
import type { DailyWeather, KnowledgeRule, Place, PlannedSession } from '../model/types.ts';
import { act, home, input, profile, saturdayMtb } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';
import { avoidOutdoorDates, needsOutdoors, weatherConflicts } from './weather.ts';

const storm = (date: string): DailyWeather => ({ date, condition: 'thunderstorm' });
const rain = (date: string): DailyWeather => ({ date, condition: 'rain', precipitationMm: 12 });
const jogger = (over = {}) =>
  input({ profiles: [profile({ hobbies: ['mtb', 'jogging'], goals: [{ kind: 'sessions', target: 4 }] })], ...over });
const jogs = (i: ReturnType<typeof input>) =>
  planWeek(i)
    .proposals.map((p) => p.session)
    .filter((s) => s.activityTypeId === 'jogging')
    .map((s) => s.start.slice(0, 10));
const park: Place = { id: 'park', name: 'Park', kind: 'outdoor', membershipIds: [], categories: [], equipment: [] };

describe('weather in the planner', () => {
  it('reads outdoor needs from the place, else from the activity', () => {
    expect(needsOutdoors(act('jogging'), undefined)).toBe(true);
    expect(needsOutdoors(act('yoga'), undefined)).toBe(false);
    expect(needsOutdoors(act('yoga'), park)).toBe(true);
    expect(needsOutdoors(act('jogging'), home)).toBe(false);
  });

  it('acts only through a weather rule, and only on the conditions it names', () => {
    const rules = input().rules;
    expect(avoidOutdoorDates(rules, [storm('2026-11-25'), rain('2026-11-26')])).toEqual(new Set(['2026-11-25']));
    expect(avoidOutdoorDates(rules, undefined).size).toBe(0);
    const noWeatherRule = rules.filter((r) => r.part !== 'weather');
    expect(avoidOutdoorDates(noWeatherRule, [storm('2026-11-25')]).size).toBe(0);
  });

  it('plans no new outdoor session on a thunderstorm day; rain changes nothing', () => {
    expect(jogs(jogger())).toEqual(['2026-11-25']);
    expect(jogs(jogger({ weather: [rain('2026-11-25')] }))).toEqual(['2026-11-25']);
    const stormy = jogs(jogger({ weather: [storm('2026-11-25')] }));
    expect(stormy).not.toContain('2026-11-25');
    expect(stormy).toHaveLength(1);
    // Without the rule the forecast is ignored.
    const rules: KnowledgeRule[] = jogger().rules.filter((r) => r.part !== 'weather');
    expect(jogs(jogger({ rules, weather: [storm('2026-11-25')] }))).toEqual(['2026-11-25']);
  });

  it('keeps indoor and home sessions on a thunderstorm day', () => {
    const all = (w?: DailyWeather[]) =>
      planWeek(input({ weather: w }))
        .proposals.map((p) => `${p.session.activityTypeId}@${p.session.start}`)
        .sort();
    expect(all([storm('2026-11-23'), storm('2026-11-24')])).toEqual(all());
  });

  it('flags planned outdoor sessions on thunderstorm days, never done or indoor ones', () => {
    const jog: PlannedSession = { ...saturdayMtb, id: 's-jog', activityTypeId: 'jogging', start: '2026-11-25T18:00' };
    const done: PlannedSession = { ...jog, id: 's-done', status: 'done' };
    const yoga: PlannedSession = { ...jog, id: 's-yoga', activityTypeId: 'yoga' };
    const i = input({
      anchors: [saturdayMtb, jog, done, yoga],
      weather: [storm('2026-11-25'), storm('2026-11-28')],
    });
    expect(weatherConflicts(i)).toEqual([
      { sessionId: 's-mtb', date: '2026-11-28', condition: 'thunderstorm' },
      { sessionId: 's-jog', date: '2026-11-25', condition: 'thunderstorm' },
    ]);
    expect(weatherConflicts({ ...i, weather: [rain('2026-11-25')] })).toEqual([]);
  });

  it('offers an outdoor session new slots only on days without thunderstorms, and a home alternative', () => {
    const jog: PlannedSession = {
      ...saturdayMtb,
      id: 's-jog',
      activityTypeId: 'jogging',
      start: '2026-11-24T18:00',
      durationMin: 45,
    };
    const i = jogger({ anchors: [saturdayMtb, jog], weather: [storm('2026-11-24'), storm('2026-11-25')] });
    const offers = replan(i, { sessionId: 's-jog', notBefore: '2026-11-24T08:00' });
    const slots = offers.flatMap((o) => (o.kind === 'new-slot' ? [o.session.start.slice(0, 10)] : []));
    expect(slots.length).toBeGreaterThan(0);
    expect(slots).not.toContain('2026-11-24');
    expect(slots).not.toContain('2026-11-25');
    expect(offers.some((o) => o.kind === 'fallback' && o.session.placeId === 'home')).toBe(true);
  });
});
