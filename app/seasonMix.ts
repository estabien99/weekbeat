import { useLiveQuery } from 'dexie-react-hooks';
import {
  SEASONS,
  seasonMix,
  type Album,
  type IsoDate,
  type MixWeek,
  type Profile,
  type Season,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import { partnersOf } from './trackData.ts';
import { STEPS, play, stepSeconds, voicesAt, type TrackPlayer } from './trackSound.ts';

const HASH = '#/saison/';
export type SeasonId = Pick<Album, 'season' | 'year'>;

/** The page of a season's mix (#207): "#/saison/autumn-2026". */
export const seasonHash = ({ season, year }: SeasonId) => `${HASH}${season}-${year}`;
export function seasonFromHash(hash: string): SeasonId | undefined {
  if (!hash.startsWith(HASH)) return undefined;
  const [season, year, ...rest] = hash.slice(HASH.length).split('-');
  if (rest.length > 0 || !SEASONS.includes(season as Season) || !/^\d{4}$/.test(year ?? '')) return undefined;
  return { season: season as Season, year: Number(year) };
}

/** A winter runs over New Year: "2026/27". */
export const seasonYears = ({ season, year }: SeasonId) =>
  season === 'winter' ? `${year}/${String(year + 1).slice(2)}` : String(year);

/** The weeks of a finished season for the person and, playing together, the household; undefined while loading. */
export function useSeasonMix(
  profile: Profile,
  id: SeasonId | undefined,
  weekStart: IsoDate,
): { partners: Profile[]; weeks: MixWeek[] } | undefined {
  return useLiveQuery(async () => {
    if (!id) return { partners: [], weeks: [] };
    const partners = await partnersOf(profile);
    const profileIds = [profile.id, ...partners.map((p) => p.id)];
    const [logs, planned, sets] = await Promise.all([
      db.loggedActivities.where('profileId').anyOf(profileIds).toArray(),
      db.plannedSessions.where('profileId').anyOf(profileIds).toArray(),
      db.practiceSets.where('profileId').anyOf(profileIds).toArray(),
    ]);
    return {
      partners,
      weeks: seasonMix({ ...id, profileIds, weekStart, logs, planned, sets, catalogue: activityCatalogue }),
    };
  }, [profile.id, profile.householdId, id?.season, id?.year, weekStart]);
}

/** How long the whole mix plays, in seconds. */
export const mixSeconds = (weeks: readonly MixWeek[]) =>
  weeks.reduce((sum, w) => sum + STEPS * stepSeconds(w.track.bpm), 0);

/** Plays the weeks one after the other, once, from week `from`. Call it from a tap only. */
export function playSeason(
  weeks: readonly MixWeek[],
  options: { profileId: string; from: number; onWeek: (index: number) => void; onEnd: () => void },
): TrackPlayer {
  return play(
    (step) => {
      const { track } = weeks[Math.floor(step / STEPS)]!;
      return {
        voices: voicesAt(track.notes, step % STEPS, { withPlanned: false, profileId: options.profileId }),
        seconds: stepSeconds(track.bpm),
      };
    },
    {
      from: options.from * STEPS,
      once: weeks.length * STEPS,
      onStep: (step) => step % STEPS === 0 && options.onWeek(step / STEPS),
      onEnd: options.onEnd,
    },
  );
}
