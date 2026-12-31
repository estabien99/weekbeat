import { useLiveQuery } from 'dexie-react-hooks';
import type { LoggedActivity, Profile } from '../core/index.ts';
import { db } from './db.ts';

/** The logs the goal's bars need: this week's, or all of them for a number, whose weekly share depends on earlier weeks (#347). */
export function useAimLogs(profile: Profile, week: LoggedActivity[] | undefined): LoggedActivity[] | undefined {
  const counts = profile.aim?.kind === 'number';
  const all = useLiveQuery(
    async () => (counts ? db.loggedActivities.where('profileId').equals(profile.id).toArray() : undefined),
    [profile.id, counts],
  );
  return counts ? all : week;
}
