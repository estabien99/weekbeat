import { describe, expect, it } from 'vitest';
import { songStory, weekChange } from './sunday.ts';

describe('weekChange', () => {
  it('closes the running week on Sunday and the last one on Monday', () => {
    const weeks = { closing: '2026-11-16', coming: '2026-11-23' };
    expect(weekChange(new Date(2026, 10, 22, 0, 5))).toEqual(weeks);
    expect(weekChange(new Date(2026, 10, 23, 23, 50))).toEqual(weeks);
  });
  it('is not there on other days', () => {
    expect(weekChange(new Date(2026, 10, 21, 12))).toBeUndefined();
    expect(weekChange(new Date(2026, 10, 24, 12))).toBeUndefined();
  });
  it('works over New Year', () => {
    expect(weekChange(new Date(2027, 0, 3, 12))).toEqual({ closing: '2026-12-28', coming: '2027-01-04' });
  });
});

describe('songStory', () => {
  it('names the loudest instrument, the fullest day and the quiet days', () => {
    expect(
      songStory([
        { day: 1, instrument: 'drums' },
        { day: 3, instrument: 'drums' },
        { day: 3, instrument: 'percussion' },
      ]),
    ).toEqual({ loudest: 'drums', fullest: 3, quiet: 5 });
  });
  it('names no favourite when there is none', () => {
    expect(
      songStory([
        { day: 0, instrument: 'drums' },
        { day: 6, instrument: 'melody' },
      ]),
    ).toEqual({ quiet: 5 });
    expect(songStory([])).toEqual({ quiet: 7 });
  });
});
