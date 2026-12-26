import { describe, expect, it } from 'vitest';
import { seasonFromHash, seasonHash, seasonYears } from './seasonMix.ts';

describe('the season in the address (#207)', () => {
  it('goes there and back, and refuses anything else', () => {
    const id = { season: 'winter', year: 2026 } as const;
    expect(seasonFromHash(seasonHash(id))).toEqual(id);
    expect(seasonYears(id)).toBe('2026/27');
    expect(seasonYears({ season: 'summer', year: 2026 })).toBe('2026');
    for (const h of ['#/saison/', '#/saison/monsoon-2026', '#/saison/summer-26', '#/saison/summer-2026-1', '#/track'])
      expect(seasonFromHash(h)).toBeUndefined();
  });
});
