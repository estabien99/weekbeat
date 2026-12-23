import { describe, expect, it } from 'vitest';
import { daylightFor, fallbackSpot } from './daylight.ts';

describe('daylight for the planner', () => {
  it('covers the seven days of the week, in local time', () => {
    const days = daylightFor('2026-12-21', { latitude: 51.2, longitude: 10.4 });
    expect(days.map((d) => d.date)).toHaveLength(7);
    expect(days[0]!.date).toBe('2026-12-21');
    expect(days[6]!.date).toBe('2026-12-27');
    expect(days.every((d) => /^\d{2}:\d{2}$/.test(d.sunrise) && /^\d{2}:\d{2}$/.test(d.sunset))).toBe(true);
  });

  it('knows no daylight without a place, or where the sun does not rise', () => {
    expect(daylightFor('2026-12-21', undefined)).toEqual([]);
    expect(daylightFor('2026-12-21', { latitude: 78, longitude: 15 })).toEqual([]);
  });

  it('stands in with the middle of Germany only on German time', () => {
    expect(fallbackSpot('Europe/Berlin')).toBeDefined();
    expect(fallbackSpot('America/New_York')).toBeUndefined();
  });
});
