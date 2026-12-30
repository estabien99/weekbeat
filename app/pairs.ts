import type { TFunction } from 'i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  pairHas,
  pairStates,
  type IsoDate,
  type JourneyRun,
  type PairState,
  type PracticeSet,
  type Profile,
  type TrackNote,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { loadJourneyData } from './journeyData.ts';
import { isPlain } from './plain.ts';
import { usePathWorld, type PathWorld } from './practiceData.ts';

/** Two things that open an extra together (#230), for one person; none in the plain mode. */
export const pairsOf = (
  profile: Profile,
  today: IsoDate,
  world: Pick<PathWorld, 'logs' | 'planned' | 'blocks'>,
  { runs, sets }: { runs: readonly JourneyRun[]; sets: readonly PracticeSet[] },
): PairState[] =>
  isPlain(profile)
    ? []
    : pairStates({
        profile,
        journeys,
        runs,
        sets,
        blocks: world.blocks,
        sessions: world.planned,
        logs: world.logs,
        exercises: exerciseLibrary,
        catalogue: activityCatalogue,
        today,
      });

/** Undefined while loading. */
export function usePairs(profile: Profile, today: IsoDate): PairState[] | undefined {
  const world = usePathWorld(profile);
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
  return world && data && pairsOf(profile, today, world, data);
}

/** Closed pairs, nearest first: one for those who like it simple, all for those with several goals. */
export const nextPairs = (states: readonly PairState[], profile: Pick<Profile, 'style'>): PairState[] => {
  const near = (s: PairState) => s.skill.done / s.skill.target + s.weeks.done / s.weeks.target;
  const closed = states.filter((s) => !s.openedOn).sort((a, b) => near(b) - near(a));
  return profile.style === 'personal' ? closed : closed.slice(0, 1);
};

export const pairName = (t: TFunction, id: string) => t(`pairs.names.${id}`);
export const pairBell = (t: TFunction, id: string) => t('pairs.bell', { what: t(`pairs.with.${id}`) });
/** The two halves in words, each with how far it is. */
export const pairHalves = (t: TFunction, { pair, skill, weeks }: PairState, skillName: string) => ({
  skill: t('pairs.skill', { name: skillName, ...skill }),
  weeks: t('pairs.weeks', { what: t(`pairs.with.${pair.id}`), ...weeks }),
});

/** Whether a note of the track belongs to a pair the person opened: a bell rings on its day. */
export function useTrackBell(profile: Profile, today: IsoDate): (note: TrackNote) => boolean {
  const opened = (usePairs(profile, today) ?? []).filter((s) => s.openedOn);
  return (n) => {
    const activity = activityCatalogue.find((a) => a.id === n.activityTypeId);
    return !!activity && opened.some((s) => pairHas(s.pair, activity));
  };
}
