import { isStretching } from '../workouts/index.ts';
import type {
  ActivityType,
  Exercise,
  Id,
  IsoDate,
  LoggedActivity,
  MuscleGroup,
  PlannedSession,
} from '../model/types.ts';

/**
 * Body areas for the "trained this week" card: the muscle groups (`MUSCLE_GROUPS`) put together the way people
 * name them. A display grouping only, not a training rule: the planner works per muscle group.
 */
export const BODY_AREAS = [
  { id: 'core', groups: ['abs', 'obliques', 'lowerBack'] },
  { id: 'back', groups: ['upperBack'] },
  { id: 'chest', groups: ['chest'] },
  { id: 'shoulders', groups: ['shoulders'] },
  { id: 'arms', groups: ['arms'] },
  { id: 'legs', groups: ['glutes', 'hips', 'quads', 'hamstrings', 'calves'] },
] as const satisfies readonly { id: string; groups: readonly MuscleGroup[] }[];

export type BodyAreaId = (typeof BODY_AREAS)[number]['id'];

export interface CoverageInput {
  /** Logs of any week; only the person's logs from `weekStart` on, for seven days, count. */
  logs: readonly LoggedActivity[];
  /** Planned sessions, to find the built-in workout a log came from. */
  sessions: readonly PlannedSession[];
  catalogue: readonly ActivityType[];
  exercises: readonly Exercise[];
}

export interface WeekCoverage {
  /** Days each muscle group was worked on (only groups worked at least once). */
  days: Partial<Record<MuscleGroup, number>>;
  /** Areas with at least one group worked, and the rest, both in `BODY_AREAS` order. */
  covered: BodyAreaId[];
  open: BodyAreaId[];
}

/**
 * What the person trained this week, from what was logged (done, not just planned). Groups are found the same way
 * the planner finds them: a built-in workout by its exercises' primary groups, else the activity's sourced groups.
 * A log merged into another counts through that one.
 */
export function weekCoverage(input: CoverageInput, profileId: Id, weekStart: IsoDate): WeekCoverage {
  const end = addDays(weekStart, 7);
  const byActivity = new Map(input.catalogue.map((a) => [a.id, a]));
  const byExercise = new Map(input.exercises.map((e) => [e.id, e]));
  const bySession = new Map(input.sessions.map((s) => [s.id, s]));
  const daysOf = new Map<MuscleGroup, Set<IsoDate>>();
  for (const l of input.logs) {
    if (l.profileId !== profileId || l.mergedIntoId) continue;
    const day = l.start.slice(0, 10);
    if (day < weekStart || day >= end) continue;
    const workout = l.plannedSessionId ? bySession.get(l.plannedSessionId)?.workout : undefined;
    const groups = workout
      ? isStretching(workout)
        ? []
        : workout.exerciseIds.flatMap((id) => byExercise.get(id)?.primary ?? [])
      : ((byActivity.get(l.activityTypeId)?.muscleGroups ?? []) as MuscleGroup[]);
    for (const g of groups) daysOf.set(g, (daysOf.get(g) ?? new Set()).add(day));
  }
  const days: Partial<Record<MuscleGroup, number>> = {};
  for (const [g, d] of daysOf) days[g] = d.size;
  const covered: BodyAreaId[] = [];
  const open: BodyAreaId[] = [];
  for (const area of BODY_AREAS) {
    (area.groups.some((g) => daysOf.has(g)) ? covered : open).push(area.id);
  }
  return { days, covered, open };
}

function addDays(iso: IsoDate, n: number): IsoDate {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
