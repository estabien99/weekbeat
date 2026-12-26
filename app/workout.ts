import type { Id, PlannedSession } from '../core/index.ts';
import { meansOf } from '../connectors/freeletics-coach/coach.ts';

/** The workout screen of a planned session: "#/workout/<session id>". */
export const WORKOUT_HASH = '#/workout';
export const workoutHash = (sessionId: Id) => `${WORKOUT_HASH}/${encodeURIComponent(sessionId)}`;

export function workoutIdFromHash(hash: string): Id | undefined {
  if (!hash.startsWith(`${WORKOUT_HASH}/`)) return undefined;
  try {
    return decodeURIComponent(hash.slice(WORKOUT_HASH.length + 1)) || undefined;
  } catch {
    return undefined;
  }
}

/** Text key of the link to a session's page: what it holds. Undefined when the session has no page. */
export function pageLinkKey(s: PlannedSession): string | undefined {
  // A booked class brings its own content.
  if (s.booking) return undefined;
  const means = meansOf(s);
  return means && { workout: 'workout.open', coach: 'means.howTo', open: 'means.question' }[means];
}

/** Lengths offered on the workout screen (issue #64); the person can also enter any whole number of minutes. */
export const LENGTH_CHOICES = [15, 25, 40] as const;
