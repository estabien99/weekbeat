import type { Equipment, Id, Place, PlannedSession, WorkoutTemplate } from '../core/index.ts';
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

type PlaceKind = Place['kind'] | undefined;

/**
 * Sessions people fill themselves, for which Weekbeat has exercises if they want some (#372): which workouts, the
 * usual one first. A class at a studio brings its own content.
 */
const IDEAS: Readonly<Record<Id, { templates: readonly Id[]; atStudio?: true }>> = {
  'weight-training': {
    templates: ['full-body-dumbbell', 'full-body-kettlebell', 'full-body', 'upper-core', 'legs-glutes'],
    atStudio: true,
  },
  kettlebell: { templates: ['full-body-kettlebell', 'full-body'], atStudio: true },
  yoga: { templates: ['mobility-round', 'core-round'] },
  'power-yoga': { templates: ['mobility-round', 'core-round'] },
  stretching: { templates: ['mobility-round'] },
  pilates: { templates: ['core-round', 'mobility-round'] },
};

export const hasIdeas = (activityTypeId: Id): boolean => activityTypeId in IDEAS;

/** The workouts that suit a session; those of a kind of its own never turn up elsewhere. */
export function templatesFor(activityTypeId: Id, all: readonly WorkoutTemplate[]): WorkoutTemplate[] {
  const own = IDEAS[activityTypeId]?.templates;
  return own ? own.flatMap((id) => all.find((t) => t.id === id) ?? []) : all.filter((t) => !t.stretches);
}

const outOfHome = (place: PlaceKind) => place === 'partner' || place === 'own';

/** What a session has to hand besides the gear at home: a kettlebell session its kettlebell, a gym its weights. */
export function gearFor(activityTypeId: Id, place: PlaceKind, atHome: readonly Equipment[]): readonly Equipment[] {
  if (activityTypeId === 'kettlebell') return [...new Set<Equipment>([...atHome, 'kettlebell'])];
  return activityTypeId === 'weight-training' && outOfHome(place) ? ['dumbbell', 'kettlebell', 'pullUpBar'] : atHome;
}

/** What a planned session is done with (`meansOf`), or `free`: nothing to choose, but there are ideas for it. */
export function sessionMeans(s: PlannedSession, place?: PlaceKind): ReturnType<typeof meansOf> | 'free' {
  const means = meansOf(s);
  if (means || s.planDay) return means;
  const ideas = IDEAS[s.activityTypeId];
  return ideas && (ideas.atStudio || !outOfHome(place)) ? 'free' : undefined;
}

/** Text key of the link to a session's page: what it holds. Undefined when the session has no page. */
export function pageLinkKey(s: PlannedSession, place?: PlaceKind): string | undefined {
  // A booked class brings its own content.
  if (s.booking) return undefined;
  const means = sessionMeans(s, place);
  return means && { workout: 'workout.open', coach: 'means.howTo', open: 'means.question', free: 'means.ideas' }[means];
}

/** Lengths offered on the workout screen (issue #64); the person can also enter any whole number of minutes. */
export const LENGTH_CHOICES = [15, 25, 40] as const;
