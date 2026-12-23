import { MICRO_MINUTES, MICRO_ROUTINES } from '../micro/index.ts';
import type { WeekbeatDB } from './db.ts';
import { isPaused } from './health.ts';
import { ValidationError } from './repo.ts';
import type { Id, IsoDateTime } from './types.ts';

/**
 * Micro sessions and micro sets (#107). These writes keep the stored records valid; counters, levels and the
 * variant of the day are derived (core/micro), never stored. Nothing is written while the plan rests.
 */

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

async function activeProfile(db: WeekbeatDB, profileId: Id, at: IsoDateTime) {
  if (!LOCAL_DATE_TIME.test(at)) throw new ValidationError('at', 'Time must be YYYY-MM-DDTHH:mm');
  const profile = await db.profiles.get(profileId);
  if (!profile) throw new ValidationError('profile', 'Unknown profile');
  if (isPaused(profile, at.slice(0, 10))) throw new ValidationError('paused', 'Nothing to log while the plan rests');
}

/**
 * Logs a micro session from the Mikro card: one tap, the routine's activity, `minutes` within `MICRO_MINUTES`. It
 * is saved on its own, never merged into a session. Returns the log's id (for undo).
 */
export async function logMicro(
  db: WeekbeatDB,
  m: { profileId: Id; routineId: Id; at: IsoDateTime; minutes: number },
): Promise<Id> {
  const routine = MICRO_ROUTINES.find((r) => r.id === m.routineId);
  if (!routine) throw new ValidationError('routine', 'Unknown micro routine');
  if (!Number.isInteger(m.minutes) || m.minutes < MICRO_MINUTES.min || m.minutes > MICRO_MINUTES.max) {
    throw new ValidationError('minutes', `A micro session lasts ${MICRO_MINUTES.min}–${MICRO_MINUTES.max} minutes`);
  }
  return db.transaction('rw', db.profiles, db.loggedActivities, async () => {
    await activeProfile(db, m.profileId, m.at);
    const id = crypto.randomUUID();
    await db.loggedActivities.add({
      id,
      profileId: m.profileId,
      activityTypeId: routine.activityTypeId,
      start: m.at,
      durationMin: m.minutes,
      source: 'manual',
      micro: true,
    });
    return id;
  });
}

/**
 * Saves a micro set ("+1 Satz") or, with `test`, the person's own test of the exercise (clean repetitions in one
 * set, or the seconds of a hold, stopped on pain or when form breaks). Returns the set's id (for undo with `removePracticeSet`).
 */
export async function addMicroSet(
  db: WeekbeatDB,
  s: {
    profileId: Id;
    exerciseId: Id;
    at: IsoDateTime;
    reps?: number;
    seconds?: number;
    test?: boolean;
    source: string;
  },
): Promise<Id> {
  if (!s.exerciseId) throw new ValidationError('exercise', 'Choose an exercise');
  if (s.reps !== undefined && (!Number.isInteger(s.reps) || s.reps < 1)) {
    throw new ValidationError('reps', 'Repetitions must be a positive whole number');
  }
  if (s.seconds !== undefined && (!Number.isInteger(s.seconds) || s.seconds < 1)) {
    throw new ValidationError('seconds', 'Seconds must be a positive whole number');
  }
  if (s.reps !== undefined && s.seconds !== undefined) {
    throw new ValidationError('seconds', 'A set has repetitions or seconds, not both');
  }
  if (s.test && s.reps === undefined && s.seconds === undefined) {
    throw new ValidationError('reps', 'A test needs the repetitions, or the seconds of a hold');
  }
  return db.transaction('rw', db.profiles, db.practiceSets, async () => {
    await activeProfile(db, s.profileId, s.at);
    const id = crypto.randomUUID();
    await db.practiceSets.add({
      id,
      profileId: s.profileId,
      exerciseId: s.exerciseId,
      at: s.at,
      source: s.source,
      ...(s.reps !== undefined ? { reps: s.reps } : {}),
      ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
      ...(s.test ? { test: true as const } : {}),
    });
    return id;
  });
}
