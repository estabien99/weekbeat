import { describe, expect, it } from 'vitest';
import { GENRES, type SongBar, type SongLayer } from '../core/index.ts';
import { BAR_STEPS, STYLES, songSeconds, songVoices } from './songSound.ts';

const layers: SongLayer[] = ['bass', 'drums', 'synth', 'percussion', 'melody', 'solo'];
const bar = (over: Partial<SongBar> = {}): SongBar => ({ part: 0, layers: 6, ...over });
const steps = Array.from({ length: BAR_STEPS }, (_, i) => i);
const heard = (genre: (typeof GENRES)[number], b: SongBar, at = 0, seed = 1) =>
  steps.map((step) => songVoices({ genre, layers, bar: b, at, step, seed }));

describe.each(GENRES)('%s', (genre) => {
  it('has complete patterns', () => {
    const s = STYLES[genre];
    for (const p of [s.kick, s.snare, s.hat, s.chords]) expect(p).toMatch(/^[x.]{16}$/);
    expect(s.bass).toMatch(/^[0-9a.]{16}$/);
    expect(s.lead).toMatch(/^[0-4.]{16}$/);
  });

  it('gets fuller with every layer', () => {
    const count = [1, 2, 3, 4, 5, 6].map(
      (n) => [0, 1, 2].flatMap((at) => heard(genre, bar({ layers: n }), at).flat()).length,
    );
    count.reduce((a, b) => {
      expect(b).toBeGreaterThan(a);
      return b;
    }, 0);
  });

  it('only makes sounds the player can play', () => {
    for (const at of [0, 1, 2, 3])
      for (const v of heard(genre, bar({ fill: true }), at).flat()) {
        expect(v.gain).toBeGreaterThan(0);
        if (v.kind === 'tone') expect(v.freq > 20 && v.freq < 5000 && v.length > 0).toBe(true);
      }
  });
});

describe('songs', () => {
  it('sound different in every genre and for every journey', () => {
    expect(new Set(GENRES.map((g) => JSON.stringify(heard(g, bar())))).size).toBe(GENRES.length);
    expect(heard('funk', bar(), 0, 1)).not.toEqual(heard('funk', bar(), 0, 2));
    expect(heard('funk', bar(), 0, 1)).toEqual(heard('funk', bar(), 0, 1));
  });

  it('have a soft pulse before the first instrument and only chords in a quiet part', () => {
    expect(heard('house', bar({ layers: 0 })).flat()).toEqual([
      { kind: 'kick', gain: 0.3 },
      { kind: 'kick', gain: 0.3 },
    ]);
    const quiet = heard('house', bar({ quiet: true })).flat();
    expect(quiet).toHaveLength(3);
    expect(quiet.every((v) => v.kind === 'tone')).toBe(true);
  });

  it('ring with the special sound in two of four bars, never in a quiet part', () => {
    const rings = (at: number, b = bar()) =>
      steps.flatMap((step) => {
        const o = { genre: 'funk' as const, layers, bar: b, at, step, seed: 1 };
        return songVoices({ ...o, special: true }).slice(songVoices(o).length);
      }).length;
    expect([0, 1, 2, 3].map((at) => rings(at))).toEqual([0, 0, 4, 4]);
    expect(rings(2, bar({ quiet: true }))).toBe(0);
    // Also before the first instrument.
    expect(rings(2, bar({ layers: 0 }))).toBe(4);
  });

  it('last four beats a bar', () => {
    expect(songSeconds('house', 30)).toBeCloseTo(60);
  });
});
