import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../core/index.ts';
import { STAGE_STEPS, hits, partVoices, stageAt } from './stageSound.ts';

const steps = Array.from({ length: STAGE_STEPS }, (_, i) => i);
const count = (who: Parameters<typeof stageAt>[0], rooms = 0) =>
  steps.reduce((n, s) => n + stageAt(who, rooms, s).voices.length, 0);

describe('the sound of the stage (#384)', () => {
  it('gives every instrument a part that is heard, and moves it with its notes', () => {
    for (const i of INSTRUMENTS) {
      expect(count([i]), i).toBeGreaterThan(0);
      expect(
        steps.some((s) => hits(i, s)),
        i,
      ).toBe(true);
      expect(
        steps.every((s) => hits(i, s)),
        i,
      ).toBe(false);
    }
  });

  it('grows with every instrument and every room, and is silent without any', () => {
    expect(count([])).toBe(0);
    expect(count(['drums', 'bass'])).toBe(count(['drums']) + count(['bass']));
    expect(count(['drums', 'drums'])).toBe(count(['drums']));
    for (let r = 1; r <= 5; r++) expect(count(['drums'], r)).toBeGreaterThan(count(['drums'], r - 1));
  });

  it('plays softly what is only planned', () => {
    const gains = (volume: number) => partVoices('bass', 0, 0, volume).map((v) => v.gain);
    expect(gains(0.5)[0]).toBeCloseTo(gains(1)[0]! / 2);
  });
});
