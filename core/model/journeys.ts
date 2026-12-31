import type { WeekbeatDB } from './db.ts';
import { isPaused } from './health.ts';
import { activePathOf, enrollPath } from './practice.ts';
import { ValidationError } from './repo.ts';
import type { Id, IsoDate, PlannedBreak, PlannedSet, StepPicture } from './types.ts';
import { MICRO_ROUTINES } from '../micro/index.ts';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Starts, steps already known, directions taken and planned snacks (#139). Everything else about a journey is derived (core/game/journeys.ts). */

/**
 * Starts a journey, or returns the run the person already has: a rested journey simply goes on. `rhythmPathId`: the
 * weekly rhythm that comes with it (#177); a rhythm the person already has stays.
 */
export async function startJourney(
  db: WeekbeatDB,
  profileId: Id,
  journeyId: Id,
  on: IsoDate,
  rhythmPathId?: Id,
): Promise<Id> {
  if (!ISO.test(on)) throw new ValidationError('startedOn', 'Day must be YYYY-MM-DD');
  if (!journeyId) throw new ValidationError('journey', 'Choose a journey');
  return db.transaction('rw', db.profiles, db.journeyRuns, db.pathEnrollments, async () => {
    if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
    const own = await db.journeyRuns.where('profileId').equals(profileId).toArray();
    const run = own.find((r) => r.journeyId === journeyId);
    if (run) return run.id;
    const id = crypto.randomUUID();
    await db.journeyRuns.add({ id, profileId, journeyId, startedOn: on });
    if (rhythmPathId && !(await activePathOf(db, profileId))) await enrollPath(db, profileId, rhythmPathId, on);
    return id;
  });
}

/** Room for typing errors only: nobody is told how much is much. */
export const MAX_MARK = 9999;

/** Lets everything the person is learning rest, and returns what did not rest yet, to undo it. */
export async function restJourneys(db: WeekbeatDB, profileId: Id): Promise<Id[]> {
  return db.transaction('rw', db.journeyRuns, async () => {
    const own = await db.journeyRuns.where('profileId').equals(profileId).toArray();
    const ids = own.filter((r) => !r.resting).map((r) => r.id);
    for (const id of ids) await db.journeyRuns.update(id, { resting: true });
    return ids;
  });
}

/** Goes on with journeys that rest, exactly where they were. */
export async function wakeJourneys(db: WeekbeatDB, runIds: readonly Id[]): Promise<void> {
  await db.transaction('rw', db.journeyRuns, async () => {
    // Dexie removes properties updated to undefined.
    for (const id of runIds) await db.journeyRuns.update(id, { resting: undefined });
  });
}

/** Puts a journey on the mixer: starts it or goes on with it, while the others rest. */
export async function plugInJourney(
  db: WeekbeatDB,
  profileId: Id,
  journeyId: Id,
  on: IsoDate,
  rhythmPathId?: Id,
): Promise<Id> {
  return db.transaction('rw', db.profiles, db.journeyRuns, db.pathEnrollments, async () => {
    const id = await startJourney(db, profileId, journeyId, on, rhythmPathId);
    await restJourneys(db, profileId);
    await wakeJourneys(db, [id]);
    return id;
  });
}

/** "I can already do this": marks a step as known, or takes that back. */
export async function setStepKnown(db: WeekbeatDB, runId: Id, stepId: Id, known: boolean): Promise<void> {
  await db.transaction('rw', db.journeyRuns, async () => {
    const run = await db.journeyRuns.get(runId);
    if (!run) throw new ValidationError('journey', 'Unknown journey');
    const others = (run.knownStepIds ?? []).filter((id) => id !== stepId);
    await db.journeyRuns.update(runId, { knownStepIds: known ? [...others, stepId] : others });
  });
}

/** How much of the skill in one go the person wants (#372); nothing takes the number away again. */
export async function setMark(db: WeekbeatDB, profileId: Id, journeyId: Id, mark: number | undefined): Promise<void> {
  if (mark !== undefined && (!Number.isInteger(mark) || mark < 1 || mark > MAX_MARK))
    throw new ValidationError('mark', `A whole number from 1 to ${MAX_MARK}`);
  await db.transaction('rw', db.journeyRuns, async () => {
    const own = await db.journeyRuns.where('profileId').equals(profileId).toArray();
    const run = own.find((r) => r.journeyId === journeyId);
    if (!run) throw new ValidationError('journey', 'Unknown journey');
    // Dexie removes properties updated to undefined.
    await db.journeyRuns.update(run.id, { mark });
  });
}

/** Takes a direction at a journey's fork, or changes it. Whether the fork is open is derived (core/game/fork.ts). */
export async function takeBranch(db: WeekbeatDB, runId: Id, branchId: Id): Promise<void> {
  if (!branchId) throw new ValidationError('journey', 'Choose a direction');
  await db.transaction('rw', db.journeyRuns, async () => {
    if (!(await db.journeyRuns.update(runId, { branchId })) && !(await db.journeyRuns.get(runId))) {
      throw new ValidationError('journey', 'Unknown journey');
    }
  });
}

export type SnackToPlan =
  | Pick<PlannedSet, 'exerciseId' | 'on' | 'journeyId' | 'part' | 'routineId'>
  | Pick<PlannedBreak, 'routineId' | 'on' | 'part' | 'exerciseId' | 'journeyId'>;

/**
 * Puts exercise snacks and short breaks on days the person confirmed; all or none. A day that already has a snack of
 * the exercise, or that break, keeps it. Nothing is planned on days the plan rests.
 */
export async function planSnacks(db: WeekbeatDB, profileId: Id, snacks: readonly SnackToPlan[]): Promise<void> {
  for (const s of snacks) {
    if (s.routineId !== undefined) {
      if (!MICRO_ROUTINES.some((r) => r.id === s.routineId)) throw new ValidationError('routine', 'Unknown break');
    } else if (!s.exerciseId) throw new ValidationError('exercise', 'Choose an exercise');
    if (!ISO.test(s.on)) throw new ValidationError('day', 'Day must be YYYY-MM-DD');
  }
  await db.transaction('rw', db.profiles, db.plannedSnacks, async () => {
    const profile = await db.profiles.get(profileId);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    if (snacks.some((s) => isPaused(profile, s.on))) {
      throw new ValidationError('paused', 'Nothing to plan while the plan rests');
    }
    const keyOf = (s: SnackToPlan) => `${s.on}|${s.exerciseId ?? `break:${s.routineId}`}`;
    const taken = new Set((await db.plannedSnacks.where('profileId').equals(profileId).toArray()).map(keyOf));
    for (const s of snacks) {
      if (taken.has(keyOf(s))) continue;
      taken.add(keyOf(s));
      const own = { id: crypto.randomUUID(), profileId, on: s.on, ...(s.part ? { part: s.part } : {}) };
      await db.plannedSnacks.add(
        s.routineId !== undefined
          ? { ...own, routineId: s.routineId }
          : { ...own, exerciseId: s.exerciseId, ...(s.journeyId ? { journeyId: s.journeyId } : {}) },
      );
    }
  });
}

/** Takes a planned snack off its day; sets already done stay. */
export async function removeSnack(db: WeekbeatDB, id: Id): Promise<void> {
  await db.plannedSnacks.delete(id);
}

/** Moves a planned snack or break to another day; a day that has it already keeps the one. */
export async function moveSnack(db: WeekbeatDB, id: Id, on: IsoDate): Promise<void> {
  if (!ISO.test(on)) throw new ValidationError('day', 'Day must be YYYY-MM-DD');
  await db.transaction('rw', db.profiles, db.plannedSnacks, async () => {
    const snack = await db.plannedSnacks.get(id);
    if (!snack) throw new ValidationError('exercise', 'Unknown practice');
    if (snack.on === on) return;
    await db.plannedSnacks.delete(id);
    await planSnacks(db, snack.profileId, [{ ...snack, on }]);
  });
}

/** Longest embedded picture, in characters; the app shrinks pictures far below it before saving. */
const MAX_PICTURE = 2_000_000;

/** Saves the person's own picture for a step, in place of an earlier one. */
export async function setStepPicture(db: WeekbeatDB, picture: Omit<StepPicture, 'id'>): Promise<void> {
  const { profileId, journeyId, stepId, image } = picture;
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image) || image.length > MAX_PICTURE) {
    throw new ValidationError('picture', 'Picture must be an embedded JPEG');
  }
  await db.transaction('rw', db.profiles, db.stepPictures, async () => {
    if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
    const id = `${profileId}/${journeyId}/${stepId}`;
    await db.stepPictures.put({ id, profileId, journeyId, stepId, image });
  });
}

export async function removeStepPicture(db: WeekbeatDB, id: Id): Promise<void> {
  await db.stepPictures.delete(id);
}
