import { useLiveQuery } from 'dexie-react-hooks';
import {
  GENRES,
  focusRun,
  journeyProgress,
  journeySong,
  pausePeriods,
  type Genre,
  type Journey,
  type JourneyRun,
  type JourneyProgress,
  type JourneySong,
  type Profile,
  type SongBar,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';
import type { SongPlayback } from './songSound.ts';
import { seedOf } from './trackSound.ts';

export const SONG_HASH = '#/song';

const MIX_HASH = '#/mix/';
/** The final mix of a finished journey, by its run. */
export const mixHash = (runId: string) => `${MIX_HASH}${encodeURIComponent(runId)}`;
export function runIdFromMixHash(hash: string): string | undefined {
  if (!hash.startsWith(MIX_HASH)) return undefined;
  try {
    return decodeURIComponent(hash.slice(MIX_HASH.length)) || undefined;
  } catch {
    return undefined;
  }
}

/** Minutes and seconds, e.g. 2:05. */
export const clock = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const genreOf = (profile: Profile): Genre => profile.genre ?? GENRES[0];

export interface SongOfJourney {
  journey: Journey;
  run: JourneyRun;
  progress: JourneyProgress;
  song: JourneySong;
}

/** The songs of the person's journeys, the one in focus first; undefined while loading. */
export function useJourneySongs(profile: Profile, today: string): SongOfJourney[] | undefined {
  const data = useLiveQuery(async () => {
    const [runs, sets, blocks] = await Promise.all([
      db.journeyRuns.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { runs, sets, blocks };
  }, [profile.id]);
  if (!data) return undefined;
  const { runs, sets, blocks } = data;
  const focus = focusRun({ journeys, runs, sets, blocks, exercises: exerciseLibrary })?.run.id;
  const pauses = pausePeriods(profile, today);
  return runs
    .flatMap((run) => {
      const journey = journeys.find((j) => j.id === run.journeyId);
      if (!journey) return [];
      const progress = journeyProgress({ journey, run, sets, blocks, exercises: exerciseLibrary });
      return [{ journey, run, progress, song: journeySong({ journey, run, progress, sets, blocks, pauses }) }];
    })
    .sort(
      (a, b) =>
        Number(b.run.id === focus) - Number(a.run.id === focus) || b.run.startedOn.localeCompare(a.run.startedOn),
    );
}

/** What the player needs for a journey's song or mix; a direction after a fork has a melody of its own. */
export const playbackOf = (
  { journey, progress, song }: SongOfJourney,
  genre: Genre,
  bars: readonly SongBar[],
): SongPlayback => ({
  genre,
  layers: song.layers,
  bars,
  seed: seedOf(progress.branch ? `${journey.id}/${progress.branch.id}` : journey.id),
});
