import { describe, expect, it } from 'vitest';
import { nextTime } from './meetTimes.ts';

const days = ['2026-11-18', '2026-11-19', '2026-11-20'];
const now = '2026-11-18T12:00';
const wed = '2026-11-18T18:00';

describe('another time for a friend', () => {
  it('is the next free slot of the planner on a new day', () => {
    expect(nextTime([wed], ['2026-11-18T20:00', '2026-11-20T17:00'], days, now)).toBe('2026-11-20T17:00');
  });
  it('is the same time on another day when the planner has none, never in the past', () => {
    expect(nextTime([wed], [], days, now)).toBe('2026-11-19T18:00');
    expect(nextTime(['2026-11-19T09:00'], [], days, now)).toBe('2026-11-20T09:00');
    // Outside the week of the session is no offer.
    expect(nextTime([wed], ['2026-11-25T18:00'], days, now)).toBe('2026-11-19T18:00');
  });
  it('stays on the day when no other is left', () => {
    expect(nextTime([wed], ['2026-11-18T20:00'], ['2026-11-18'], now)).toBe('2026-11-18T20:00');
    expect(nextTime([wed], [], ['2026-11-18'], now)).toBe(wed);
  });
});
