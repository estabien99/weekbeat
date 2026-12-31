import { isStretching } from '../workouts/templates.ts';
import type { WeekbeatDB } from './db.ts';
import { ValidationError } from './repo.ts';
import type {
  ActivityType,
  Id,
  IsoDate,
  IsoDateTime,
  LoggedActivity,
  PlannedSession,
  Profile,
  WorkoutSet,
} from './types.ts';

/**
 * What a person managed in guided workouts (#230). Shown to them again next time. The game and the skills read none
 * of it, and a smaller number than last time has no effect anywhere. The next mix only looks at which exercises have a
 * number at all, to see what somebody keeps leaving out (#357).
 */

/** Anything heavier is a typing mistake. */
const MOST_KG = 1000;
const wholeFrom1 = (n: number) => Number.isInteger(n) && n >= 1;

export interface NewWorkoutSet {
  sessionId: Id;
  exerciseId: Id;
  /** 1 for the first set of the exercise. */
  set: number;
  at: IsoDateTime;
  /** Repetitions, or seconds for a hold; without either the set is not kept (or no longer). */
  reps?: number;
  seconds?: number;
  /** The weight in kilograms, next to repetitions or seconds. */
  kg?: number;
}

/** Keeps one set. The same set of the same workout again replaces it, so a number can be corrected. */
export async function saveWorkoutSet(db: WeekbeatDB, s: NewWorkoutSet): Promise<void> {
  if (!wholeFrom1(s.set)) throw new ValidationError('set', 'Sets count from 1');
  if (s.reps !== undefined && !wholeFrom1(s.reps))
    throw new ValidationError('reps', 'Repetitions must be a positive whole number');
  if (s.seconds !== undefined && !wholeFrom1(s.seconds))
    throw new ValidationError('seconds', 'Seconds must be a positive whole number');
  if (s.reps !== undefined && s.seconds !== undefined)
    throw new ValidationError('seconds', 'A set has repetitions or seconds, not both');
  if (s.kg !== undefined && !(Number.isFinite(s.kg) && s.kg > 0 && s.kg <= MOST_KG))
    throw new ValidationError('kg', 'A weight must be more than 0 kg');
  const id = `${s.sessionId}:${s.exerciseId}:${s.set}`;
  await db.transaction('rw', db.plannedSessions, db.workoutSets, async () => {
    const session = await db.plannedSessions.get(s.sessionId);
    if (!session) throw new ValidationError('session', 'Unknown session');
    if (s.reps === undefined && s.seconds === undefined) {
      await db.workoutSets.delete(id);
      return;
    }
    // A corrected number keeps the time the set was done.
    const at = (await db.workoutSets.get(id))?.at ?? s.at;
    await db.workoutSets.put({
      id,
      profileId: session.profileId,
      sessionId: s.sessionId,
      exerciseId: s.exerciseId,
      set: s.set,
      at,
      ...(s.reps !== undefined ? { reps: s.reps } : { seconds: s.seconds }),
      ...(s.kg !== undefined ? { kg: s.kg } : {}),
    });
  });
}

/** The rest between sets the clock counts to; undefined for "as it feels". */
export async function setRest(db: WeekbeatDB, profileId: Id, restSec: number | undefined): Promise<void> {
  if (restSec !== undefined && !wholeFrom1(restSec))
    throw new ValidationError('restSec', 'Rest must be a positive whole number of seconds');
  if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(profileId, { restSec });
}

/** The sets of one exercise in one workout, first to last. */
export const setsOf = (sets: readonly WorkoutSet[], sessionId: Id, exerciseId: Id): WorkoutSet[] =>
  sets.filter((s) => s.sessionId === sessionId && s.exerciseId === exerciseId).sort((a, b) => a.set - b.set);

/** The latest workout before this one with numbers for the exercise. */
export function lastTime(
  sets: readonly WorkoutSet[],
  sessionId: Id,
  exerciseId: Id,
): { on: IsoDate; sets: WorkoutSet[] } | undefined {
  // Looking at an older workout, "last time" is before that one.
  const own = sets.filter((s) => s.sessionId === sessionId).map((s) => s.at);
  const before = own.length > 0 ? own.reduce((a, b) => (a < b ? a : b)) : undefined;
  let latest: WorkoutSet | undefined;
  for (const s of sets)
    if (
      s.exerciseId === exerciseId &&
      s.sessionId !== sessionId &&
      (before === undefined || s.at <= before) &&
      (!latest || s.at > latest.at)
    )
      latest = s;
  return latest && { on: latest.at.slice(0, 10), sets: setsOf(sets, latest.sessionId, exerciseId) };
}

/** How long one set per exercise is enough for a beginner. The owner's product choice; the source names no length. */
export const EASY_START_DAYS = 14;

/**
 * Whether a beginner is in the first two weeks of strength training on the day of this session: no strength training
 * logged and no workout done more than `EASY_START_DAYS` before it.
 */
export function inEasyStart(
  profile: Pick<Profile, 'id' | 'level'>,
  session: Pick<PlannedSession, 'id' | 'start'>,
  history: { planned: readonly PlannedSession[]; logs: readonly LoggedActivity[] },
  activities: readonly Pick<ActivityType, 'id' | 'category'>[],
): boolean {
  if (profile.level !== 'beginner') return false;
  const strength = new Set(activities.filter((a) => a.category === 'strength').map((a) => a.id));
  const starts = [
    ...history.planned.filter(
      (s) =>
        s.profileId === profile.id &&
        s.id !== session.id &&
        s.status === 'done' &&
        s.workout &&
        !isStretching(s.workout),
    ),
    ...history.logs.filter((l) => l.profileId === profile.id && strength.has(l.activityTypeId)),
  ].map((x) => x.start.slice(0, 10));
  const day = Date.parse(session.start.slice(0, 10));
  return starts.every((d) => day - Date.parse(d) < EASY_START_DAYS * 86_400_000);
}
