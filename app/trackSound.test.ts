import { describe, expect, it } from 'vitest';
import { INSTRUMENTS, type Instrument, type TrackNote } from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { STEPS, stepSeconds, soundOf, stepVoices, type TrackSoundOptions, type Voice, voicesAt } from './trackSound.ts';

const note = (day: number, instrument: Instrument, over: Partial<TrackNote> = {}): TrackNote => ({
  id: `${day}-${instrument}`,
  profileId: 'p',
  day,
  instrument,
  done: true,
  kind: 'session',
  ...over,
});
const own = { withPlanned: true, profileId: 'p' };
const all = (notes: TrackNote[], o: TrackSoundOptions = own) =>
  Array.from({ length: STEPS }, (_, i) => voicesAt(notes, i, o));
const loudness = (steps: Voice[][]) => steps.flat().reduce((sum, v) => sum + v.gain, 0);

describe('voicesAt', () => {
  it('adds the fanfare to played days only, a note longer with every big challenge', () => {
    const extra = (n: TrackNote, fanfare: number) =>
      all([n], { ...own, fanfare }).flat().length - all([n]).flat().length;
    expect([0, 1, 2, 9].map((n) => extra(note(2, 'bass'), n))).toEqual([0, 2, 4, 8]);
    expect(extra(note(2, 'bass', { done: false }), 2)).toBe(0);
    expect(extra(note(2, 'bass', { profileId: 'someone-else' }), 2)).toBe(0);
  });

  it('rings a bell on done days with an activity of an opened pair, never for someone else', () => {
    const extra = (n: TrackNote) =>
      all([n], { ...own, bell: (x) => x.activityTypeId === 'mtb' }).flat().length - all([n]).flat().length;
    expect(extra(note(2, 'bass', { activityTypeId: 'mtb' }))).toBe(2);
    expect(extra(note(2, 'melody', { activityTypeId: 'yoga' }))).toBe(0);
    expect(extra(note(2, 'bass', { activityTypeId: 'mtb', done: false }))).toBe(0);
    expect(extra(note(2, 'bass', { activityTypeId: 'mtb', profileId: 'someone-else' }))).toBe(0);
  });

  it('leaves a rest day to the pulse', () => {
    const pulse = loudness(all([]));
    expect(all([]).filter((s) => s.length > 0)).toHaveLength(7);
    expect(
      all([])
        .flat()
        .every((v) => v.kind === 'kick' && v.gain < 0.2),
    ).toBe(true);
    expect(pulse).toBeGreaterThan(0);
  });

  it('gives every instrument something to play on its own day only', () => {
    for (const i of INSTRUMENTS) {
      const steps = all([note(2, i)]);
      expect(steps.slice(8, 12).flat().length, i).toBeGreaterThan(1);
      expect(steps.slice(12).flat(), i).toHaveLength(4);
    }
  });

  it('plays planned notes softer than done ones, and not at all when switched off', () => {
    const planned = [note(1, 'melody', { done: false })];
    expect(loudness(all(planned))).toBeLessThan(loudness(all([note(1, 'melody')])));
    expect(all(planned, { ...own, withPlanned: false })).toEqual(all([]));
  });

  it('is no louder for two sessions on the same instrument and day', () => {
    expect(all([note(1, 'drums'), note(1, 'drums', { id: 'b' })])).toEqual(all([note(1, 'drums')]));
  });

  it('adds a second melody on days both are active, soft until both have played', () => {
    const [mine, theirs] = [note(1, 'drums'), note(1, 'drums', { id: 'q', profileId: 'q' })];
    const melody = (notes: TrackNote[]) =>
      all(notes)
        .flat()
        .flatMap((v) => (v.kind === 'tone' && v.wave === 'triangle' ? [v.gain] : []));
    expect(melody([mine])).toEqual([]);
    expect(melody([mine, { ...theirs, day: 2 }])).toEqual([]);
    expect(melody([mine, theirs])).toHaveLength(4);
    expect(melody([mine, { ...theirs, done: false }])[0]).toBeLessThan(melody([mine, theirs])[0]!);
  });

  it('lets another person answer higher and softer', () => {
    const freq = (steps: Voice[][]) => steps.flat().flatMap((v) => (v.kind === 'tone' ? [v] : []));
    const [mine] = freq(all([note(1, 'melody')]));
    const [theirs] = freq(all([note(1, 'melody', { profileId: 'q' })]));
    expect(theirs!.freq).toBeGreaterThan(mine!.freq);
    expect(theirs!.gain).toBeLessThan(mine!.gain);
  });

  it('plays a week in a few seconds at every tempo', () => {
    for (const bpm of [72, 92, 112]) expect(stepSeconds(bpm) * STEPS).toBeLessThan(7);
  });
});

describe('stepVoices', () => {
  it('gives every step of every journey a sound of its own', () => {
    const all = journeys.flatMap((j) => [
      ...j.steps.map((_, i) => JSON.stringify(stepVoices(soundOf(j, undefined, i), i))),
      ...(j.fork?.branches ?? []).flatMap((b) =>
        b.steps.map((_, k) => {
          const i = j.steps.length + k;
          return JSON.stringify(stepVoices(soundOf(j, b, i), i));
        }),
      ),
    ]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('sounds different for journeys on the same instrument, on each of them', () => {
    for (const instrument of INSTRUMENTS) {
      for (const index of [0, 1, 2, 3, 4, 5]) {
        const [a, b] = ['one', 'two'].map((id) => JSON.stringify(stepVoices({ id, instrument }, index)));
        expect(a, instrument).not.toBe(b);
      }
    }
  });

  it('is short, always the same, and gets more layers on the way', () => {
    const journey = { id: 'one', instrument: 'melody' } as const;
    expect(stepVoices(journey, 0)).toEqual(stepVoices(journey, 0));
    expect(stepVoices(journey, 0)).toHaveLength(12);
    expect(stepVoices(journey, 4).flat().length).toBeGreaterThan(stepVoices(journey, 0).flat().length);
  });
});
