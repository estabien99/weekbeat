import { describe, expect, it } from 'vitest';
import { gesture } from './useRecordDrag.ts';

describe('pulling a record out by hand', () => {
  it('lets a finger scroll, and lifts once it rested', () => {
    expect(gesture(true, 0, 100)).toBe('wait');
    expect(gesture(true, 30, 100)).toBe('leave');
    expect(gesture(true, 0, 300)).toBe('lift');
  });
  it('lifts at once with a mouse, but not for a shaky click', () => {
    expect(gesture(false, 3, 2000)).toBe('wait');
    expect(gesture(false, 12, 5)).toBe('lift');
  });
});
