import type { Id, IsoDate, Journey, JourneyRun, PracticeBlock, PracticeSet } from '../model/types.ts';
import type { JourneyProgress, JourneyStepProgress } from './journeys.ts';
import { INSTRUMENTS, type Instrument } from './track.ts';
import { SONG_TUNING } from './tuning.ts';

/**
 * A journey's song (#139): every step done adds an instrument and a part, every practice day makes the part of its
 * step longer, and a longer break becomes a quiet passage. Derived from the sets, never stored. Nothing gets shorter,
 * more sets on a day change nothing, and days the plan rests add nothing.
 */
export type SongLayer = Instrument | 'solo';

export interface SongBar {
  /** Index of the part it belongs to. */
  part: number;
  /** How many of the song's layers play. */
  layers: number;
  /** A break: only a few soft chords. */
  quiet?: true;
  /** Last bar of a finished part, leads over to the next one. */
  fill?: true;
}

export interface SongPart {
  step: JourneyStepProgress;
  /** Index of the step in the journey. */
  index: number;
  /** Different days the step was practised (0 for a step the person could do already). */
  days: number;
  /** Bars of the part, quiet ones included. */
  bars: number;
  /** Index of its first bar in the song. */
  from: number;
  /** Has a quiet passage. */
  quiet: boolean;
}

export interface JourneySong {
  /** `songLayers` of the journey. */
  layers: SongLayer[];
  /** Layers unlocked so far. */
  unlocked: number;
  parts: SongPart[];
  bars: SongBar[];
}

/** The layers in the order they come in: the journey's own instrument first, the solo last. */
export const songLayers = ({ instrument }: Pick<Journey, 'instrument'>): SongLayer[] => [
  instrument,
  ...INSTRUMENTS.filter((i) => i !== instrument),
  'solo',
];

const daysBetween = (a: IsoDate, b: IsoDate) =>
  Math.round((new Date(`${b}T12:00`).getTime() - new Date(`${a}T12:00`).getTime()) / 86_400_000);

export function journeySong(input: {
  journey: Journey;
  run: JourneyRun;
  progress: JourneyProgress;
  /** Sets and blocks of the person; other people's are ignored. */
  sets: readonly PracticeSet[];
  blocks?: readonly PracticeBlock[];
  /** Days the plan rests (`pausePeriods`). */
  pauses?: readonly { from: IsoDate; to: IsoDate }[];
}): JourneySong {
  const { journey, run, progress, sets, blocks = [], pauses = [] } = input;
  const layers = songLayers(journey);
  const exerciseOf = (s: PracticeSet): Id | undefined =>
    s.exerciseId ?? blocks.find((b) => b.id === s.blockId)?.exerciseId;
  const own = sets.filter((s) => s.profileId === run.profileId);

  const parts: SongPart[] = [];
  const bars: SongBar[] = [];
  let opens = run.startedOn;
  let last: IsoDate | undefined;
  for (const [index, step] of progress.steps.entries()) {
    if (step.state === 'next') break;
    const until = step.doneOn;
    const days = step.known
      ? []
      : [...new Set(own.filter((s) => exerciseOf(s) === step.step.exerciseId).map((s) => s.at.slice(0, 10)))]
          .filter((d) => d >= opens && (!until || d <= until) && !pauses.some((p) => p.from <= d && d <= p.to))
          .sort();
    const done = step.state === 'done';
    if (!done && days.length === 0) break;
    const from = bars.length;
    const part = parts.length;
    const playing = Math.min(layers.length, done ? index + 1 : index);
    const add = (count: number, extra: Partial<SongBar> = {}) => {
      for (let i = 0; i < count; i++) bars.push({ part, layers: playing, ...extra });
    };
    for (const day of days) {
      if (last && daysBetween(last, day) >= SONG_TUNING.quietAfterDays) add(SONG_TUNING.quietBars, { quiet: true });
      add(SONG_TUNING.barsPerDay);
      last = day;
    }
    // Known already, or met by a block's test alone: the part still has its place.
    if (days.length === 0) add(SONG_TUNING.barsPerDay);
    if (done) bars[bars.length - 1] = { ...bars.at(-1)!, fill: true };
    parts.push({
      step,
      index,
      days: days.length,
      bars: bars.length - from,
      from,
      quiet: bars.slice(from).some((b) => b.quiet),
    });
    if (until) opens = until;
  }
  const unlocked = Math.min(layers.length, progress.steps.filter((s) => s.state === 'done').length);
  return { layers, unlocked, parts, bars };
}
