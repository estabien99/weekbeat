import { useLiveQuery } from 'dexie-react-hooks';
import {
  REMIX_TUNING,
  currentRemix,
  isPaused,
  newInstrument,
  remixDirections,
  remixDue,
  remixTrack,
  songWeeks,
  toIsoDate,
  trackAlbums,
  type ActivityType,
  type Place,
  type Profile,
  type Remix,
  type RemixDirection,
  type Track,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import { mondayIso } from './trackData.ts';

export interface RemixChoice {
  direction: RemixDirection;
  track: Track;
  /** `new`: what to try, and where if it is one of the person's places. */
  activity?: ActivityType;
  place?: Place;
}

export interface RemixState {
  /** It is time to ask, and there are enough songs to start from. */
  due: boolean;
  /** Chosen last, still to come or running. */
  current?: Remix;
  choices: RemixChoice[];
}

/** Where the next weeks could go (#138), worked out from the person's own songs; undefined while loading. */
export function useRemix(profile: Profile, now: Date): RemixState | undefined {
  const today = toIsoDate(now);
  const weekStart = mondayIso(now);
  const rows = useLiveQuery(async () => {
    const [logs, planned, sets, places, memberships] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.places.toArray(),
      db.memberships.toArray(),
    ]);
    return { logs, planned, sets, places, memberships };
  }, [profile.id]);
  if (!rows) return undefined;
  const catalogue = activityCatalogue;
  const albums = trackAlbums({ profileId: profile.id, weekStart, catalogue, ...rows });
  const found = newInstrument({ profile, catalogue, today, ...rows });
  const choices = remixDirections(profile).flatMap((direction): RemixChoice[] => {
    if (direction === 'new' && !found) return [];
    const extra = direction === 'new' ? found : undefined;
    const track = remixTrack({ profile, albums, direction, catalogue, activity: extra?.activity });
    return track ? [{ direction, track, ...extra }] : [];
  });
  const current = currentRemix(profile, today);
  return {
    due:
      !current &&
      !isPaused(profile, today) &&
      remixDue(profile, today) &&
      songWeeks(albums) >= REMIX_TUNING.minSongs &&
      choices.length > 0,
    ...(current ? { current } : {}),
    choices,
  };
}
