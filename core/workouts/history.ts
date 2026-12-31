import { isStretching } from './templates.ts';
import { intensityOf, intensityThresholds } from '../knowledge.ts';
import type {
  ActivityType,
  Exercise,
  Id,
  IsoDate,
  KnowledgeRule,
  LoggedActivity,
  MuscleGroup,
  PlannedSession,
  WorkoutSet,
} from '../model/types.ts';

/**
 * What a person did before, for the next mix (#357). All of it is a product choice, not a training rule: it only
 * decides between exercises that fit anyway, never how often or how much somebody trains.
 */
export interface MixHistory {
  /** Muscle groups at work the day before or earlier that day: others come first in a workout against the clock. */
  tired?: ReadonlySet<MuscleGroup> | undefined;
  /** Exercises the person keeps swapping or leaving out: they come when nothing else fits. */
  putOff?: ReadonlySet<Id> | undefined;
  /** The last workout of this kind had only a few rounds: the small numbers, so that more of them fit. */
  small?: boolean | undefined;
}

/** So often in a row an exercise is swapped or left out before Weekbeat stops bringing it first. */
const OFTEN = 2;
/** Up to so many rounds are few. */
const FEW_ROUNDS = 2;

const counts = (s: PlannedSession) => s.status === 'accepted' || s.status === 'done';

/**
 * Exercises the person swapped or left out at least twice since they last did them. Left out: a finished workout with
 * numbers for at least two others and none for this one. Doing it again brings it back.
 */
export function putOffBy(
  profileId: Id,
  sessions: readonly PlannedSession[],
  sets: readonly Pick<WorkoutSet, 'sessionId' | 'exerciseId'>[],
): Set<Id> {
  const times = new Map<Id, number>();
  const more = (id: Id) => times.set(id, (times.get(id) ?? 0) + 1);
  const own = sessions
    // A day of the person's own plan is what they wrote.
    .filter((s) => s.profileId === profileId && counts(s) && s.workout && !s.planDay)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  for (const { id, status, workout } of own) {
    if (status === 'done') {
      const with_ = new Set(sets.filter((x) => x.sessionId === id).map((x) => x.exerciseId));
      for (const e of workout!.exerciseIds) {
        if (with_.size >= 2 && !with_.has(e)) more(e);
        else times.delete(e);
      }
    }
    workout!.swapped?.forEach(more);
  }
  return new Set([...times].filter(([, n]) => n >= OFTEN).map(([id]) => id));
}

/** The muscle groups that built-in workouts and vigorous activities worked the day before and earlier that day. */
export function tiredFor(
  session: { id?: Id; profileId: Id; start: string },
  sessions: readonly PlannedSession[],
  logs: readonly LoggedActivity[],
  {
    exercises,
    catalogue,
    rules,
  }: {
    exercises: readonly Exercise[];
    catalogue: readonly ActivityType[];
    rules: readonly KnowledgeRule[];
  },
): Set<MuscleGroup> {
  const from = dayBefore(session.start.slice(0, 10));
  const limits = intensityThresholds(rules);
  const near = (s: { id: Id; profileId: Id; start: string }) =>
    s.profileId === session.profileId && s.id !== session.id && s.start.slice(0, 10) >= from && s.start < session.start;
  const did = [
    ...sessions.filter((s) => near(s) && counts(s)),
    ...logs.filter((l) => near(l) && !l.mergedIntoId && l.plannedSessionId !== (session.id ?? '')),
  ];
  return new Set(
    did.flatMap((s) => {
      if ('workout' in s && s.workout) {
        if (isStretching(s.workout)) return [];
        const ids = s.workout.exerciseIds;
        return exercises.filter((e) => ids.includes(e.id)).flatMap((e) => e.primary);
      }
      const activity = catalogue.find((a) => a.id === s.activityTypeId);
      return activity && limits && intensityOf(activity.met, limits) === 'vigorous'
        ? ((activity.muscleGroups ?? []) as MuscleGroup[])
        : [];
    }),
  );
}

function dayBefore(day: IsoDate): IsoDate {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Whether the last finished workout of this kind before the session had only a few counted rounds. */
export function hadFewRounds(
  templateId: Id,
  session: { id?: Id; profileId: Id; start: string },
  sessions: readonly PlannedSession[],
): boolean {
  const last = sessions
    .filter(
      (s) =>
        s.profileId === session.profileId &&
        s.id !== session.id &&
        s.status === 'done' &&
        s.start < session.start &&
        s.workout?.templateId === templateId,
    )
    .sort((a, b) => b.start.localeCompare(a.start))[0];
  const rounds = last?.workout?.rounds;
  return rounds !== undefined && rounds <= FEW_ROUNDS;
}
