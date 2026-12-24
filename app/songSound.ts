import type { Genre, SongBar, SongLayer } from '../core/index.ts';
import { play, type TrackPlayer, type Voice } from './trackSound.ts';

/**
 * How a journey's song sounds (#139): the song says which layers play in each bar, the genre how each of them plays.
 * The patterns are our own, everything is synthesised on the device. The journey's id shifts the melody, so two
 * journeys in the same genre are two songs.
 */
export const BAR_STEPS = 16;

interface Style {
  bpm: number;
  /** One chord root per bar, in semitones. */
  roots: readonly [number, number, number, number];
  minor: boolean;
  /** 16 steps each: `x` hits; the bass has semitones above the root (`a` = 10), the lead steps of the scale. */
  kick: string;
  snare: string;
  hat: string;
  bass: string;
  chords: string;
  lead: string;
  waves: { bass: OscillatorType; chords: OscillatorType; lead: OscillatorType };
  chordCutoff: number;
  /** Off-steps come this much of a step later. */
  swing: number;
  /** Length of a note in steps. */
  hold: { bass: number; chords: number; lead: number };
}

const SHORT = { bass: 2.2, chords: 2.4, lead: 2.6 };

export const STYLES: Record<Genre, Style> = {
  hiphop: {
    bpm: 88,
    roots: [0, 0, 3, 10],
    minor: true,
    kick: 'x..x......x..x..',
    snare: '....x.......x...',
    hat: 'x.x.x.xxx.x.x.x.',
    bass: '0..0......7..a..',
    chords: 'x.....x.........',
    lead: '0.....2.3...2...',
    waves: { bass: 'sine', chords: 'triangle', lead: 'triangle' },
    chordCutoff: 1500,
    swing: 0.22,
    hold: SHORT,
  },
  lofi: {
    bpm: 78,
    roots: [0, 5, 10, 3],
    minor: true,
    kick: 'x.....x.x.......',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    bass: '0.....0.7...0...',
    chords: 'x.........x.....',
    lead: '4...2...3.....1.',
    waves: { bass: 'sine', chords: 'triangle', lead: 'sine' },
    chordCutoff: 900,
    swing: 0.3,
    hold: { ...SHORT, chords: 7 },
  },
  house: {
    bpm: 120,
    roots: [0, 0, 8, 10],
    minor: true,
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    bass: '..0...0...0..00.',
    chords: 'x..x..x...x..x..',
    lead: '0.2.4.2.3.2.0...',
    waves: { bass: 'sawtooth', chords: 'sawtooth', lead: 'square' },
    chordCutoff: 1600,
    swing: 0,
    hold: SHORT,
  },
  funk: {
    bpm: 104,
    roots: [0, 0, 5, 3],
    minor: true,
    kick: 'x..x..x...x.....',
    snare: '....x..x....x..x',
    hat: 'x.xxx.xxx.xxx.xx',
    bass: '0..0..7.0.a.0.7.',
    chords: '..x..x....x..x..',
    lead: '4.43..2.0.2...3.',
    waves: { bass: 'square', chords: 'sawtooth', lead: 'square' },
    chordCutoff: 1300,
    swing: 0.12,
    hold: SHORT,
  },
  synthwave: {
    bpm: 96,
    roots: [0, 8, 3, 10],
    minor: true,
    kick: 'x.......x.......',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    bass: '0000000000000000',
    chords: 'x...............',
    lead: '0...4...3...2.1.',
    waves: { bass: 'sawtooth', chords: 'sawtooth', lead: 'sawtooth' },
    chordCutoff: 1100,
    swing: 0,
    hold: { bass: 0.9, chords: 15, lead: 2.6 },
  },
  acoustic: {
    bpm: 92,
    roots: [0, 7, 9, 5],
    minor: false,
    kick: 'x.......x.......',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    bass: '0.......7.......',
    chords: 'x.x.x.x.x.x.x.x.',
    lead: '4.2.1...2...0...',
    waves: { bass: 'triangle', chords: 'triangle', lead: 'triangle' },
    chordCutoff: 2600,
    swing: 0,
    hold: SHORT,
  },
  ambient: {
    bpm: 66,
    roots: [0, 5, 8, 3],
    minor: true,
    kick: 'x...............',
    snare: '................',
    hat: '........x.......',
    bass: '0...............',
    chords: 'x...............',
    lead: '4.......2.......',
    waves: { bass: 'sine', chords: 'triangle', lead: 'sine' },
    chordCutoff: 700,
    swing: 0,
    hold: { bass: 14, chords: 15, lead: 8 },
  },
};

const hz = (semitones: number) => 110 * 2 ** (semitones / 12);
const stepLength = (genre: Genre) => 60 / STYLES[genre].bpm / 4;

/** How long so many bars last, in seconds. */
export const songSeconds = (genre: Genre, bars: number) => bars * BAR_STEPS * stepLength(genre);

/** What is heard at one of a bar's sixteen steps. */
export function songVoices(o: {
  genre: Genre;
  layers: readonly SongLayer[];
  bar: SongBar;
  /** Index of the bar in the song. */
  at: number;
  step: number;
  seed: number;
  /** The journey's special sound was found (#177). */
  special?: boolean;
}): Voice[] {
  const { genre, bar, at, step, seed } = o;
  const style = STYLES[genre];
  const length = stepLength(genre);
  const on = new Set(o.layers.slice(0, bar.layers));
  const offset = style.roots[at % 4]!;
  const root = offset > 7 ? offset - 12 : offset;
  const third = style.minor ? ([0, 5, 7].includes(offset) ? 3 : 4) : offset === 9 ? 3 : 4;
  const scale = style.minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
  const note = (n: number) => scale[(n + seed) % scale.length]!;
  const tone = (wave: OscillatorType, n: number, steps: number, gain: number, cutoff: number): Voice => ({
    kind: 'tone',
    wave,
    freq: hz(n),
    length: length * steps,
    gain,
    cutoff,
  });
  const noise = (seconds: number, gain: number, highpass: number): Voice => ({
    kind: 'noise',
    length: seconds,
    gain,
    highpass,
  });
  const chord = (steps: number, gain: number, wave: OscillatorType, cutoff: number) =>
    [0, third, 7].map((n) => tone(wave, 12 + root + n, steps, gain, cutoff));

  if (bar.quiet) return step === 0 ? chord(15, 0.07, 'triangle', 800) : [];
  // Glockenspiel: a bright run in the second half of every four bars.
  const bells =
    o.special && at % 4 > 1 && step % 4 === 0 ? [tone('sine', 36 + note(step / 4 + at), 4, 0.08, 6000)] : [];
  // Before the first instrument there is only a soft pulse.
  if (on.size === 0) return [...(step % 8 === 0 ? [{ kind: 'kick', gain: 0.3 } as const] : []), ...bells];

  const roll = bar.fill && step > 11;
  const voices: Voice[] = [];
  const bass = style.bass[step]!;
  if (on.has('bass') && bass !== '.' && !roll) {
    const wave = style.waves.bass;
    const up = bass === 'a' ? 10 : Number(bass);
    voices.push(tone(wave, root - 12 + up, style.hold.bass, 0.3, wave === 'sine' ? 2000 : 480));
  }
  if (on.has('drums')) {
    if (style.kick[step] === 'x') voices.push({ kind: 'kick', gain: 0.7 });
    if (style.snare[step] === 'x' || roll) voices.push(noise(0.15, 0.22, 1500));
    if (style.hat[step] === 'x') voices.push(noise(0.04, 0.08, 7500));
  }
  if (on.has('synth') && style.chords[step] === 'x') {
    voices.push(...chord(style.hold.chords, 0.06, style.waves.chords, style.chordCutoff));
  }
  if (on.has('percussion')) {
    if (step % 4 === 3 - (at % 2)) voices.push(noise(0.06, 0.13, 4200));
    if (step % 8 === 6) voices.push({ ...tone('sine', 31, 1, 0.1, 5000), length: 0.08 } as Voice);
  }
  const lead = style.lead[step]!;
  if (on.has('melody') && lead !== '.') {
    voices.push(tone(style.waves.lead, 24 + note(Number(lead)), style.hold.lead, 0.1, 2600));
  }
  if (on.has('solo') && (genre === 'ambient' ? step % 8 === 4 : (step + at) % 3 === 0)) {
    voices.push(tone(style.waves.lead, 36 + note(step * 2 + at * 3), 2, 0.065, 3600));
  }
  return [...voices, ...bells];
}

export interface SongPlayback {
  genre: Genre;
  layers: readonly SongLayer[];
  bars: readonly SongBar[];
  special?: boolean;
  seed: number;
}

/**
 * Plays the song from a bar to its end. `current` is asked at every step, so a new genre is heard at once. Call it
 * from a tap only.
 */
export function playSong(
  current: () => SongPlayback,
  o: { from: number; onBar: (bar: number) => void; onEnd: () => void },
): TrackPlayer {
  return play(
    (n) => {
      const { genre, layers, bars, seed, special } = current();
      const at = Math.floor(n / BAR_STEPS);
      const step = n % BAR_STEPS;
      const bar = bars[at];
      const seconds = stepLength(genre);
      return {
        voices: bar ? songVoices({ genre, layers, bar, at, step, seed, special }) : [],
        seconds,
        late: step % 2 ? seconds * STYLES[genre].swing : 0,
      };
    },
    {
      from: o.from * BAR_STEPS,
      once: current().bars.length * BAR_STEPS,
      onStep: (n) => n % BAR_STEPS === 0 && o.onBar(n / BAR_STEPS),
      onEnd: o.onEnd,
    },
  );
}
