import type { Id } from '../core/index.ts';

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

/** Lengths offered on the workout screen (issue #64); the person can also enter any whole number of minutes. */
export const LENGTH_CHOICES = [15, 25, 40] as const;
