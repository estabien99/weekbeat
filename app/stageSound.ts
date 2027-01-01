import type { Instrument } from '../core/index.ts';
import { stepSeconds, type Heard, type Voice } from './trackSound.ts';

/**
 * How the stage sounds (#384): one song of eight bars in which every instrument has its own part, so a new record is
 * heard as a new part. Plain functions; the player in `trackSound.ts` turns them into sound.
 */
export const BAR = 8;
export const STAGE_STEPS = 8 * BAR;

const PART = {
  kick: 'x..x..x.',
  snare: '....x...',
  hat: 'x.x.x.xx',
  bass: '0..07.0.',
  lead: '4.2.3..1',
  chords: 'x..x....',
} as const;
/** The chords under it; the last two are major ones, in semitones from A. */
const ROOTS = [0, 0, -4, -2] as const;
const SCALE = [0, 3, 5, 7, 10] as const;
const hz = (semitones: number) => 110 * 2 ** (semitones / 12);

/** What an instrument plays at a step of its bar. */
export function partVoices(instrument: Instrument, step: number, bar: number, volume = 1): Voice[] {
  const root = ROOTS[bar % ROOTS.length]!;
  const tone = (wave: OscillatorType, n: number, length: number, gain: number, cutoff: number): Voice => ({
    kind: 'tone',
    wave,
    freq: hz(n),
    length,
    gain: gain * volume,
    cutoff,
  });
  const noise = (length: number, gain: number, highpass: number): Voice => ({
    kind: 'noise',
    length,
    gain: gain * volume,
    highpass,
  });
  switch (instrument) {
    case 'drums':
      return [
        ...(PART.kick[step] === 'x' ? [{ kind: 'kick', gain: 0.75 * volume } as const] : []),
        ...(PART.snare[step] === 'x' ? [noise(0.15, 0.25, 1500)] : []),
        ...(PART.hat[step] === 'x' ? [noise(0.04, 0.09, 7500)] : []),
      ];
    case 'bass':
      return PART.bass[step] === '.' ? [] : [tone('sawtooth', root - 12 + Number(PART.bass[step]), 0.3, 0.36, 480)];
    case 'melody':
      return PART.lead[step] === '.'
        ? []
        : [tone('triangle', 24 + SCALE[(Number(PART.lead[step]) + bar) % SCALE.length]!, 0.36, 0.17, 3000)];
    case 'percussion':
      return step % 2 ? [noise(0.06, 0.2, 4500)] : [];
    case 'synth':
      return PART.chords[step] === 'x'
        ? [0, root < 0 ? 4 : 3, 7].map((n) => tone('sawtooth', 12 + root + n, 0.42, 0.05, 1400))
        : [];
  }
}

/** Every room that is reached adds a high voice of its own. */
const roomVoices = (step: number, rooms: number): Voice[] =>
  Array.from({ length: Math.min(rooms, 5) }, (_, i) => i + 1).flatMap((r) => {
    const [s, b] = [step % BAR, Math.floor(step / BAR)];
    return (s + b * 3) % (7 - r) === 0
      ? [
          {
            kind: 'tone',
            wave: 'sine',
            freq: hz(36 + SCALE[(s + b + r) % SCALE.length]!),
            length: 0.4,
            gain: 0.05,
            cutoff: 5000,
          },
        ]
      : [];
  });

/** All that plays on the stage at one of its steps. */
export const stageAt = (instruments: readonly Instrument[], rooms: number, step: number): Heard => ({
  voices: [
    ...[...new Set(instruments)].flatMap((i) => partVoices(i, step % BAR, Math.floor(step / BAR))),
    ...roomVoices(step, rooms),
  ],
  seconds: stepSeconds(118),
});

/** What sounds on a day of the week, and how loud. */
export interface DayPart {
  instrument: Instrument;
  volume: number;
}
/** Planned is clearly there, clearly quieter than done. */
export const PLANNED = 0.4;
export const WEEK_STEPS = 7 * BAR;

/** The week as a drum machine (#384): a bar for every day, and every record that stands there plays its part. */
export const weekAt = (days: readonly (readonly DayPart[])[], step: number): Heard => {
  const [s, day] = [step % BAR, Math.floor(step / BAR)];
  const loudest = new Map<Instrument, number>();
  for (const { instrument, volume } of days[day] ?? [])
    loudest.set(instrument, Math.max(volume, loudest.get(instrument) ?? 0));
  return {
    voices: [
      // A quiet pulse marks each day, so a day off is part of the beat.
      ...(s === 0 ? [{ kind: 'kick', gain: 0.14 } as const] : []),
      ...[...loudest].flatMap(([instrument, volume]) => partVoices(instrument, s, day, volume)),
    ],
    seconds: stepSeconds(118),
  };
};

/** Who is heard with a clear note at a step, so it can move with it; the hi-hat alone does not count. */
export const hits = (instrument: Instrument, step: number): boolean =>
  partVoices(instrument, step % BAR, Math.floor(step / BAR)).some((v) => v.kind !== 'noise' || v.length > 0.05);
