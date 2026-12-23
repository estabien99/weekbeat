import { INSTRUMENTS, type Instrument, type Track, type TrackNote } from '../core/index.ts';

/**
 * The sound of "Your track" (#138): 7 days × 4 steps in one pentatonic scale, so any week fits together. The notes
 * of a step are worked out by plain functions; the player below only turns them into Web Audio. Everything is
 * synthesised on the device: no samples, no downloads, no recording.
 */

export const STEPS_PER_DAY = 4;
export const STEPS = 7 * STEPS_PER_DAY;

/** One thing to hear, `length` seconds long. Frequencies in Hz, `gain` 0–1. */
export type Voice =
  | { kind: 'tone'; wave: OscillatorType; freq: number; length: number; gain: number; cutoff: number }
  | { kind: 'noise'; length: number; gain: number; highpass: number }
  | { kind: 'kick'; gain: number };

export interface TrackSoundOptions {
  /** Also play what is still planned, softly. */
  withPlanned: boolean;
  /** Whose track it is; other people's notes answer a fifth higher and a little softer. */
  profileId: string;
  /** Moves everything up the scale by this many notes (journey steps). */
  shift?: number;
}

const PENTATONIC = [0, 3, 5, 7, 10] as const;
const hz = (semitones: number) => 110 * 2 ** (semitones / 12);
const degree = (n: number) => PENTATONIC[n % PENTATONIC.length]!;
/** Planned notes: clearly there, clearly quieter. */
const SOFT = 0.35;
const PARTNER = 0.7;
const FIFTH = 7;

function voicesOf(instrument: Instrument, day: number, step: number, volume: number, up: number): Voice[] {
  const root = degree(day) + up;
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
    case 'bass':
      return step === 1 ? [] : [tone('sawtooth', root - 12, 0.28, 0.34, 420)];
    case 'drums':
      return [
        ...(step % 2 === 0 ? [{ kind: 'kick', gain: 0.8 * volume } as const] : []),
        ...(step === 2 ? [noise(0.14, 0.32, 1500)] : []),
        noise(0.04, 0.12, 7000),
      ];
    case 'melody':
      return [tone('triangle', 24 + degree(day + step * 2) + up, 0.4, 0.16, 3000)];
    case 'synth':
      return step === 0 ? [0, 3, 7].map((n) => tone('square', 12 + root + n, 0.75, 0.09, 1300)) : [];
    case 'percussion':
      return step % 2 ? [noise(0.05, 0.2, 4500)] : [tone('sine', 36 + root, 0.07, 0.16, 5000)];
  }
}

/** Everything heard at one of the loop's 28 steps. An instrument sounds once per person and day. */
export function voicesAt(notes: readonly TrackNote[], step: number, o: TrackSoundOptions): Voice[] {
  const day = Math.floor(step / STEPS_PER_DAY);
  const inDay = step % STEPS_PER_DAY;
  const heard = notes.filter((n) => n.day === day && (n.done || o.withPlanned));
  // A quiet pulse marks each day, so the pause is part of the beat.
  const pulse: Voice[] = inDay === 0 ? [{ kind: 'kick', gain: 0.16 }] : [];
  const people = [...new Set(heard.map((n) => n.profileId))];
  return [
    ...pulse,
    ...people.flatMap((person) =>
      INSTRUMENTS.flatMap((instrument) => {
        const same = heard.filter((n) => n.profileId === person && n.instrument === instrument);
        if (same.length === 0) return [];
        const partner = person !== o.profileId;
        const volume = (same.some((n) => n.done) ? 1 : SOFT) * (partner ? PARTNER : 1);
        return voicesOf(instrument, day + (o.shift ?? 0), inDay, volume, partner ? FIFTH : 0);
      }),
    ),
  ];
}

/** Seconds per step; a little slower than a strict sixteenth, so a whole week takes about five seconds. */
export const stepSeconds = (bpm: number) => (60 / bpm / 4) * 1.15;

/**
 * The sound a journey's step unlocks (#139): a short phrase on the journey's instrument that gets a new layer with
 * every other step.
 */
export function stepNotes(instrument: Instrument, index: number): TrackNote[] {
  const layers = [instrument, ...INSTRUMENTS.filter((i) => i !== instrument)].slice(0, 1 + Math.floor(index / 2));
  return [0, 1, 2].flatMap((day) =>
    layers.map((i): TrackNote => ({
      id: `${day}-${i}`,
      profileId: 'step',
      day,
      instrument: i,
      done: true,
      kind: 'session',
    })),
  );
}

const STEP_SOUND_STEPS = 3 * STEPS_PER_DAY;

/** Plays a step's sound once; every step starts on another note, so no two of a journey sound the same. */
export function playStepSound(instrument: Instrument, index: number): TrackPlayer {
  const track = { notes: stepNotes(instrument, index), bpm: 100 };
  return playTrack(
    () => ({ track, options: { withPlanned: true, profileId: 'step', shift: index } }),
    undefined,
    STEP_SOUND_STEPS,
  );
}

export interface TrackPlayer {
  stop: () => void;
}

/** Only one thing plays at a time; starting another stops it. */
let running: TrackPlayer | undefined;
let shared: { ac: AudioContext; out: AudioNode } | undefined;

/** One audio context for the app, made on the first tap (browsers allow sound only then). */
function audio(): { ac: AudioContext; out: AudioNode } {
  if (!shared) {
    const ac = new AudioContext();
    const out = ac.createDynamicsCompressor();
    const master = ac.createGain();
    master.gain.value = 0.7;
    out.connect(master).connect(ac.destination);
    shared = { ac, out };
  }
  return shared;
}

function sound(ac: AudioContext, out: AudioNode, v: Voice, at: number): void {
  const gain = ac.createGain();
  gain.connect(out);
  if (v.kind === 'noise') {
    const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * v.length), ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const source = ac.createBufferSource();
    const filter = ac.createBiquadFilter();
    source.buffer = buffer;
    filter.type = 'highpass';
    filter.frequency.value = v.highpass;
    gain.gain.value = v.gain;
    source.connect(filter).connect(gain);
    source.start(at);
    return;
  }
  const osc = ac.createOscillator();
  if (v.kind === 'kick') {
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    gain.gain.setValueAtTime(v.gain, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + 0.25);
    return;
  }
  const filter = ac.createBiquadFilter();
  osc.type = v.wave;
  osc.frequency.value = v.freq;
  filter.frequency.value = v.cutoff;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(v.gain, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + v.length);
  osc.connect(filter).connect(gain);
  osc.start(at);
  osc.stop(at + v.length + 0.02);
}

/**
 * Plays the loop until `stop`, or only its first `once` steps. `current` is asked at every step, so a session ticked
 * off while it plays is heard at once. `onStep` fires when a step is heard. Call it from a tap only.
 */
export function playTrack(
  current: () => { track: Pick<Track, 'notes' | 'bpm'>; options: TrackSoundOptions },
  onStep: (step: number) => void = () => {},
  once?: number,
): TrackPlayer {
  running?.stop();
  const { ac, out } = audio();
  void ac.resume();
  let step = 0;
  let played = 0;
  let next = ac.currentTime + 0.06;
  const shown = new Set<ReturnType<typeof setTimeout>>();
  const timer = setInterval(() => {
    // A sleeping tab wakes up late: go on from now instead of playing everything it missed at once.
    if (next < ac.currentTime - 0.5) next = ac.currentTime + 0.06;
    if (once !== undefined && played >= once) {
      clearInterval(timer);
      // Let the last notes ring out.
      const id = setTimeout(() => player.stop(), 900);
      shown.add(id);
      return;
    }
    while (next < ac.currentTime + 0.12 && (once === undefined || played < once)) {
      const { track, options } = current();
      for (const v of voicesAt(track.notes, step, options)) sound(ac, out, v, next);
      const heard = step;
      const id = setTimeout(
        () => {
          shown.delete(id);
          onStep(heard);
        },
        Math.max(0, (next - ac.currentTime) * 1000),
      );
      shown.add(id);
      step = (step + 1) % STEPS;
      played++;
      next += stepSeconds(track.bpm);
    }
  }, 25);
  const player: TrackPlayer = {
    stop: () => {
      clearInterval(timer);
      shown.forEach(clearTimeout);
      // A player that was already replaced must not silence the new one.
      if (running !== player) return;
      running = undefined;
      void ac.suspend();
    },
  };
  running = player;
  return player;
}
