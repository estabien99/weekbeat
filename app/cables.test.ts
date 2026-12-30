import { describe, expect, it } from 'vitest';
import { cablePath, tiePath, type Box } from './cables.ts';

/** Three columns of 100 with gaps of 12, lines of 60 with gaps of 40. */
const pad = (column: number, line: number): Box => ({
  left: column * 112,
  right: column * 112 + 100,
  top: line * 100,
  bottom: line * 100 + 60,
});
/** Where the cable passes a line: the x of its straight parts. */
const passes = (path: string) => [...path.matchAll(/L([\d.]+) /g)].map((m) => Number(m[1]));

describe('the way of a cable', () => {
  it('goes from the middle of one pad to the middle of the next', () => {
    expect(cablePath(pad(0, 0), pad(1, 1), [pad(0, 0), pad(1, 1)])).toBe('M50 60C50 80 162 80 162 100');
  });

  it('passes pads in between through the gap nearest to it', () => {
    const all = [pad(0, 0), pad(0, 1), pad(1, 1), pad(2, 1), pad(0, 2), pad(1, 2)];
    expect(passes(cablePath(pad(0, 0), pad(0, 2), all))).toEqual([106]);
    expect(passes(cablePath(pad(1, 0), pad(1, 2), all))).toEqual([106]);
  });

  it('goes straight on where no pad is in the way', () => {
    expect(passes(cablePath(pad(1, 0), pad(1, 2), [pad(1, 0), pad(0, 1), pad(1, 2)]))).toEqual([162]);
  });

  it('never runs behind another pad, over several lines as well', () => {
    const all = [0, 1, 2, 3].flatMap((line) => [0, 1, 2].map((column) => pad(column, line)));
    for (const from of [0, 1, 2])
      for (const to of [0, 1, 2]) {
        const at = passes(cablePath(pad(from, 0), pad(to, 3), all));
        expect(at).toHaveLength(2);
        for (const x of at) for (const p of all) expect(x > p.left - 6 && x < p.right + 6).toBe(false);
      }
  });
});

describe('the line between two places that go together', () => {
  it('swings above places side by side, and goes down between the rows where they wrap', () => {
    const [a, b, below] = [pad(0, 0), pad(2, 0), pad(0, 1)];
    const all = [a, b, below];
    expect(tiePath(a, b, all)).toMatch(/^M50 0C50 -28 /);
    expect(tiePath(below, b, all)).toBe(cablePath(b, below, all));
    expect(tiePath(b, below, all)).toBe(cablePath(b, below, all));
  });
});
