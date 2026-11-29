import { describe, expect, it } from 'vitest';
import { endTime } from './format.ts';

describe('endTime', () => {
  it('adds the duration to the start time', () => {
    expect(endTime('2026-11-21T06:50', 50)).toBe('07:40');
  });
  it('wraps past midnight', () => {
    expect(endTime('2026-11-21T23:30', 45)).toBe('00:15');
  });
});
