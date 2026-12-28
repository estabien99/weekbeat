import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../model/types.ts';
import { gym, home, input, profile } from './fixtures.ts';
import { timeNow } from './now.ts';
import type { PlanInput } from './types.ts';

const TUE = '2026-11-24';
const planned = (id: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'jogging',
  start: '2026-11-27T18:00',
  durationMin: 30,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const ask = (minutes: number, over: Partial<PlanInput> = {}, now = `${TUE}T10:02`, own: object = {}) =>
  timeNow(
    input({
      profiles: [profile({ hobbies: ['jogging', 'yoga', 'weight-training'], ...own })],
      programmes: [],
      anchors: [],
      availability: [],
      ...over,
    }),
    { profileId: 'p-a', now, minutes },
  );
const text = (r: ReturnType<typeof ask>) =>
  r.offers.map((o) => `${o.session.activityTypeId} ${o.session.start.slice(11)} ${o.session.durationMin}`);

describe('time now', () => {
  it('offers the own activities from now on, cut to the time there is, at any hour', () => {
    const r = ask(30, { places: [home] });
    expect(text(r)).toEqual(expect.arrayContaining(['jogging 10:05 30', 'yoga 10:05 30']));
    expect(r.offers.every((o) => !o.moves)).toBe(true);
    expect(text(ask(30, { places: [home] }, `${TUE}T22:30`))).toContain('yoga 22:30 30');
  });

  it('counts the way to a place, there and back', () => {
    const r = ask(60, { places: [{ ...gym, openingHours: undefined }] });
    const lift = r.offers.find((o) => o.session.activityTypeId === 'weight-training')!;
    expect([lift.session.placeId, lift.session.start.slice(11), lift.session.durationMin, lift.travelMin]).toEqual([
      'gym',
      '10:20',
      30,
      15,
    ]);
    expect(text(ask(30, { places: [gym] })).some((x) => x.startsWith('weight-training'))).toBe(false);
  });

  it('brings a planned session forward first, down to half of it', () => {
    const anchors = [planned('run')];
    const [first] = ask(30, { anchors }).offers;
    expect(first).toMatchObject({ moves: { id: 'run', start: '2026-11-27T18:00' }, session: { durationMin: 30 } });
    const [half] = ask(15, { anchors }).offers;
    expect(half).toMatchObject({ moves: { id: 'run', durationMin: 30 }, session: { durationMin: 15 } });
    const long = ask(20, { anchors: [planned('long', { effort: 'long' })] });
    expect(long.offers.some((o) => o.moves)).toBe(false);
    const short = ask(10, { anchors });
    expect(short.offers.some((o) => o.moves)).toBe(false);
  });

  it('leaves classes, dates with a friend, what is over and other weeks alone', () => {
    const anchors = [
      planned('class', { booking: {} }),
      planned('date', { meet: { with: 'Alex' } }),
      planned('past', { start: '2026-11-23T18:00' }),
      planned('next', { start: '2026-12-01T18:00' }),
    ];
    expect(ask(60, { anchors }).offers.some((o) => o.moves)).toBe(false);
  });

  it('ends before a class that starts soon', () => {
    const anchors = [planned('class', { activityTypeId: 'hiit', booking: {}, start: `${TUE}T10:30` })];
    expect(text(ask(60, { anchors, places: [home] }))).toContain('yoga 10:05 25');
  });

  it('needs no bike or hall away from home, and offers something at home when little fits', () => {
    const otherWeeks = [{ week: '2026-11-23', days: [{ day: 2 as const, away: true as const, windows: [] }] }];
    const r = ask(45, {}, undefined, { hobbies: ['mtb', 'weight-training'], otherWeeks });
    expect(r.offers.length).toBeGreaterThan(0);
    for (const o of r.offers) {
      expect(o.session.placeId).toBeUndefined();
      expect(o.session.activityTypeId).not.toBe('mtb');
    }
  });

  it('offers nothing in a pause, and says when the goal is reached', () => {
    expect(ask(60, {}, undefined, { pausedUntil: '2026-11-30' }).offers).toEqual([]);
    expect(ask(60).goalMet).toBe(false);
    const done = ['a', 'b', 'c'].map((id) => planned(id, { status: 'done', start: '2026-11-23T08:00' }));
    expect(ask(60, { anchors: done }).goalMet).toBe(true);
  });

  it('stops at midnight and asks four at most', () => {
    expect(ask(60, {}, `${TUE}T23:58`).offers).toEqual([]);
    const many = { hobbies: ['jogging', 'yoga', 'hiit', 'pilates', 'tabata', 'dancing', 'boxing'] };
    expect(ask(60, {}, undefined, many).offers).toHaveLength(4);
  });
});
