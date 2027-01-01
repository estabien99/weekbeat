import type { Id, LoggedActivity, PlannedSession, Profile } from '../core/index.ts';
import { sameFamily } from './families.ts';

/** Without anything to go by (a product choice, as for "Ich habe jetzt Zeit"). */
const ASKED_MIN = 30;

/** How long a session of a sport will likely be: as the last time, as planned, or as the person's sessions are. */
export function usualLength(
  profile: Profile,
  activityTypeId: Id,
  logs: readonly Pick<LoggedActivity, 'activityTypeId' | 'durationMin' | 'start'>[],
  sessions: readonly PlannedSession[],
): number {
  const last = (xs: readonly { activityTypeId: Id; durationMin: number; start: string }[]) =>
    xs.filter((x) => sameFamily(x.activityTypeId, activityTypeId)).sort((a, b) => b.start.localeCompare(a.start))[0]
      ?.durationMin;
  return last(logs) ?? last(sessions) ?? profile.preferredSessionMin ?? sessions.at(-1)?.durationMin ?? ASKED_MIN;
}
