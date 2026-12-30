import { describe, expect, it } from 'vitest';
import { badEnd, minutesBetween } from './useStartEnd.ts';

const bad = (start: string, end: string) => badEnd(start, minutesBetween(start, end));

describe('start and end of a session', () => {
  it('gives the length, also past midnight', () => {
    expect(minutesBetween('10:30', '11:20')).toBe(50);
    expect(minutesBetween('23:30', '00:15')).toBe(45);
  });

  it('takes a long day and a late evening, but not an end before the start', () => {
    expect(bad('07:00', '21:00')).toBe(false);
    expect(bad('23:30', '00:15')).toBe(false);
    expect(bad('18:10', '18:00')).toBe(true);
    expect(bad('18:00', '18:00')).toBe(true);
  });
});
