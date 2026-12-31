import { describe, expect, it } from 'vitest';
import { gearAt } from './gearAt.ts';

describe('gear from home (#357)', () => {
  const places = [
    { id: 'home', kind: 'home' as const },
    { id: 'gym', kind: 'partner' as const },
  ];
  const gear = ['kettlebell'] as const;
  const at = (start: string, placeId?: string) =>
    gearAt({ start, placeId }, gear, places, {
      otherWeeks: [{ week: '2026-11-16', days: [{ day: 7, away: true, windows: [] }] }],
    });

  it('is there at home and without a place', () => {
    expect(at('2026-11-18T12:00')).toEqual(gear);
    expect(at('2026-11-18T12:00', 'home')).toEqual(gear);
  });

  it('is not there in a gym, at a place that is gone or on a day away', () => {
    expect(at('2026-11-18T12:00', 'gym')).toEqual([]);
    expect(at('2026-11-18T12:00', 'gone')).toEqual([]);
    expect(at('2026-11-22T12:00')).toEqual([]);
    expect(at('2026-11-29T12:00')).toEqual(gear);
  });

  it('is nothing while nobody has ticked any', () => {
    expect(gearAt({ start: '2026-11-18T12:00' }, undefined, places, undefined)).toEqual([]);
  });
});
