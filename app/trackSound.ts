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
  /** Big challenges done (#177): each lets the fanfare on the person's played days ring one note longer. */
  fanfare?: number;
  /** Whether a note belongs to a pair the person opened (#230): a bell rings on its day once it is done. */
  bell?: (note: TrackNote) => boolean;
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
  const played = heard.some((n) => n.done && n.profileId === o.profileId);
  const fanfare: Voice[] =
    o.fanfare && played && inDay >= STEPS_PER_DAY - Math.min(o.fanfare, STEPS_PER_DAY)
      ? [0, 12].map((up) => ({
          kind: 'tone',
          wave: 'sawtooth',
          freq: hz(12 + degree(inDay) + up),
          length: 0.3,
          gain: 0.09,
          cutoff: 2200,
        }))
      : [];
  const bell: Voice[] =
    inDay === 0 && heard.some((n) => n.done && n.profileId === o.profileId && o.bell?.(n))
      ? [36, 43].map((up) => ({
          kind: 'tone',
          wave: 'sine',
          freq: hz(degree(day) + up),
          length: 0.9,
          gain: 0.08,
          cutoff: 6000,
        }))
      : [];
  // Two people on the same day: a second melody joins in, soft until both have played (#207).
  const both = new Set(heard.filter((n) => n.done).map((n) => n.profileId)).size > 1;
  const second: Voice[] =
    people.length > 1 && inDay % 2 === 1
      ? [24, 24 + FIFTH].map((up) => ({
          kind: 'tone',
          wave: 'triangle',
          freq: hz(degree(day + inDay) + up),
          length: 0.45,
          gain: 0.12 * (both ? 1 : SOFT),
          cutoff: 2600,
        }))
      : [];
  return [
    ...pulse,
    ...fanfare,
    ...bell,
    ...second,
    ...people.flatMap((person) =>
      INSTRUMENTS.flatMap((instrument) => {
        const same = heard.filter((n) => n.profileId === person && n.instrument === instrument);
        if (same.length === 0) return [];
        const partner = person !== o.profileId;
        const volume = (same.some((n) => n.done) ? 1 : SOFT) * (partner ? PARTNER : 1);
        return voicesOf(instrument, day, inDay, volume, partner ? FIFTH : 0);
      }),
    ),
  ];
}

/** Seconds per step; a little slower than a strict sixteenth, so a whole week takes about five seconds. */
export const stepSeconds = (bpm: number) => (60 / bpm / 4) * 1.15;

const STEP_SOUND_STEPS = 3 * STEPS_PER_DAY;
/** The step of a day on which each instrument is heard most clearly; journey phrases are made of these. */
const HIT: Record<Instrument, number> = { bass: 0, drums: 2, melody: 0, synth: 0, percussion: 0 };

/** A number from an id, always the same one. */
export function seedOf(id: string): number {
  let seed = 2166136261;
  for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  return seed;
}

/** Which of the twelve steps a journey's phrase plays on: always the first, and four more picked by its id. */
function phraseOf(journeyId: string): Set<number> {
  let seed = seedOf(journeyId);
  const free = Array.from({ length: STEP_SOUND_STEPS - 1 }, (_, i) => i + 1);
  const hits = new Set([0]);
  while (hits.size < 5) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    hits.add(free.splice(Math.floor((seed / 2 ** 32) * free.length), 1)[0]!);
  }
  return hits;
}

/**
 * The sound a journey's step unlocks (#139): the journey's own phrase on its instrument, three beats long. Every step
 * starts it one place further on and one note higher, and every other step adds a new layer. The phrase comes from the
 * journey's id, so it stays the same when journeys are added.
 */
export function stepVoices(journey: { id: string; instrument: Instrument }, index: number): Voice[][] {
  const phrase = phraseOf(journey.id);
  const layers = INSTRUMENTS.filter((i) => i !== journey.instrument).slice(0, Math.floor(index / 2));
  return Array.from({ length: STEP_SOUND_STEPS }, (_, step) => {
    const day = Math.floor(step / STEPS_PER_DAY) + index;
    return [
      ...(step % STEPS_PER_DAY === 0 ? [{ kind: 'kick', gain: 0.16 } as const] : []),
      ...(phrase.has((step + index) % STEP_SOUND_STEPS)
        ? voicesOf(journey.instrument, day, HIT[journey.instrument], 1, 0)
        : []),
      ...layers.flatMap((i) => voicesOf(i, day, step % STEPS_PER_DAY, 0.6, 0)),
    ];
  });
}

/** What a step's sound is built from: after a fork, the direction has a phrase of its own. */
export const soundOf = (
  journey: { id: string; instrument: Instrument; steps: readonly unknown[] },
  branch: { id: string } | undefined,
  index: number,
) => ({
  id: branch && index >= journey.steps.length ? `${journey.id}/${branch.id}` : journey.id,
  instrument: journey.instrument,
});

/** Plays a step's sound once. */
export function playStepSound(journey: { id: string; instrument: Instrument }, index: number): TrackPlayer {
  const steps = stepVoices(journey, index);
  return play((step) => ({ voices: steps[step]!, seconds: stepSeconds(100) }), { once: STEP_SOUND_STEPS });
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
 * Plays the loop until `stop`. `current` is asked at every step, so a session ticked
 * off while it plays is heard at once. `onStep` fires when a step is heard. Call it from a tap only.
 */
export function playTrack(
  current: () => { track: Pick<Track, 'notes' | 'bpm'>; options: TrackSoundOptions },
  onStep?: (step: number) => void,
): TrackPlayer {
  return play((step) => {
    const { track, options } = current();
    return { voices: voicesAt(track.notes, step, options), seconds: stepSeconds(track.bpm) };
  }, onStep && { onStep });
}

/** What is heard at a step: its voices, how long it lasts and how much later it sounds (swing), in seconds. */
export interface Heard {
  voices: Voice[];
  seconds: number;
  late?: number;
}

/** The player behind all of them: loops over `loop` steps (a week's 28), or plays steps `from` to `once` and stops. */
export function play(
  heardAt: (step: number) => Heard,
  {
    onStep = () => {},
    onEnd = () => {},
    once,
    from = 0,
    loop = STEPS,
  }: { onStep?: (step: number) => void; onEnd?: () => void; once?: number; from?: number; loop?: number } = {},
): TrackPlayer {
  running?.stop();
  const { ac, out } = audio();
  void ac.resume();
  let step = from;
  let next = ac.currentTime + 0.06;
  const shown = new Set<ReturnType<typeof setTimeout>>();
  const timer = setInterval(() => {
    // A sleeping tab wakes up late: go on from now instead of playing everything it missed at once.
    if (next < ac.currentTime - 0.5) next = ac.currentTime + 0.06;
    if (once !== undefined && step >= once) {
      clearInterval(timer);
      // Let the last notes ring out.
      const id = setTimeout(() => {
        player.stop();
        onEnd();
      }, 900);
      shown.add(id);
      return;
    }
    while (next < ac.currentTime + 0.12 && (once === undefined || step < once)) {
      const { voices, seconds, late = 0 } = heardAt(step);
      for (const v of voices) sound(ac, out, v, next + late);
      const heard = step;
      const id = setTimeout(
        () => {
          shown.delete(id);
          onStep(heard);
        },
        Math.max(0, (next - ac.currentTime) * 1000),
      );
      shown.add(id);
      step = once === undefined ? (step + 1) % loop : step + 1;
      next += seconds;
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
