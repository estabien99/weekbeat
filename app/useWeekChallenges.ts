import { useLiveQuery } from 'dexie-react-hooks';
import { gameEnabled, isPaused, starsOf, type Profile } from '../core/index.ts';
import { db } from './db.ts';
import { isPlain } from './plain.ts';
import { mondayIso } from './trackData.ts';
import { challengeWeeks, comingByPlan } from './weekChallengeData.ts';

/** This week's three with what stands in the plan for them, and all stars so far; nothing in the plain mode or a pause. */
export function useWeekChallenges(profile: Profile, today: string) {
  const data = useLiveQuery(async () => {
    const own = <T extends 'loggedActivities' | 'plannedSessions' | 'practiceSets'>(table: T) =>
      db[table].where('profileId').equals(profile.id).toArray();
    const [household, logs, planned, sets] = await Promise.all([
      db.households.get(profile.householdId),
      own('loggedActivities'),
      own('plannedSessions'),
      own('practiceSets'),
    ]);
    return { gameMode: household?.gameMode, data: { logs, planned, sets } as Parameters<typeof challengeWeeks>[2] };
  }, [profile.id, profile.householdId]);
  if (!data || !gameEnabled(profile, data.gameMode) || isPlain(profile) || isPaused(profile, today)) return undefined;
  const weeks = challengeWeeks(profile, today, data.data);
  const week = weeks.at(-1);
  if (week?.weekStart !== mondayIso(new Date(`${today}T12:00`))) return undefined;
  return { week, stars: starsOf(weeks), coming: comingByPlan(profile, today, data.data, week) };
}
