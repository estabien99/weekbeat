import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../core/index.ts';
import { BAR, PLANNED, STAGE_STEPS, WEEK_STEPS, hits, partVoices, stageAt, weekAt } from './stageSound.ts';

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

  it('plays the week day by day: only what stands there, once per instrument, and a pulse on every day', () => {
    const bass = (volume: number) => ({ instrument: 'bass' as const, volume });
    const days = [[bass(1)], [], [bass(PLANNED), bass(1)], [bass(PLANNED)], [], [], []];
    const gain = (day: number) => weekAt(days, day * BAR).voices.flatMap((v) => (v.kind === 'tone' ? [v.gain] : []));
    expect(gain(1)).toEqual([]);
    expect(gain(2)).toEqual(gain(0));
    expect(gain(3)[0]).toBeCloseTo(gain(0)[0]! * PLANNED);
    const pulses = Array.from({ length: WEEK_STEPS }, (_, i) => weekAt(days, i).voices).filter((v) =>
      v.some((x) => x.kind === 'kick'),
    );
    expect(pulses).toHaveLength(7);
  });
});
