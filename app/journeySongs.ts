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
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';

export const SONG_HASH = '#/song';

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
