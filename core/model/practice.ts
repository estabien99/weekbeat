import { pathById } from '../paths/catalogue.ts';
import { toIsoDate } from '../week.ts';
import type { WeekbeatDB } from './db.ts';
import { isPaused } from './health.ts';
import { ValidationError } from './repo.ts';
import type { Id, IsoDate, IsoDateTime, PathEnrollment, PracticeBlock, PracticeTest } from './types.ts';

/**
 * Übungsblöcke and path enrollments (#66). These writes keep the stored records valid; the day target and all
 * progress are derived elsewhere (core/practice, core/paths), never stored.
 */

/** Block length in weeks the concept doc sets for an Übungsblock ("2–4 weeks on one movement"). */
export const BLOCK_WEEKS = { min: 2, max: 4 } as const;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/** Last planned day of a block (inclusive), before any early end. */
export const blockLastDay = (b: Pick<PracticeBlock, 'startOn' | 'weeks'>): IsoDate =>
  addDays(b.startOn, b.weeks * 7 - 1);

/** Day the block stops counting: its early end, else its last day. */
export const blockEnd = (b: Pick<PracticeBlock, 'startOn' | 'weeks' | 'endedOn'>): IsoDate => {
  const last = blockLastDay(b);
  return b.endedOn && b.endedOn < last ? b.endedOn : last;
};

/** Running on `day`: started, not past its end, and no retest yet (the retest closes the block). */
export const blockActive = (b: PracticeBlock, day: IsoDate): boolean =>
  b.startOn <= day && day <= blockEnd(b) && !b.retest && !(b.endedOn && b.endedOn <= day);

function validateTest(t: PracticeTest, field: string): void {
  if (!ISO.test(t.on)) throw new ValidationError(field, 'Test day must be YYYY-MM-DD');
  if (!Number.isInteger(t.reps) || t.reps < 0) throw new ValidationError(field, 'Repetitions must be a whole number');
}

export function validatePracticeBlock(b: Omit<PracticeBlock, 'id'>): void {
  if (!ISO.test(b.startOn)) throw new ValidationError('startOn', 'Start must be YYYY-MM-DD');
  if (!Number.isInteger(b.weeks) || b.weeks < BLOCK_WEEKS.min || b.weeks > BLOCK_WEEKS.max) {
    throw new ValidationError('weeks', `A block runs ${BLOCK_WEEKS.min}–${BLOCK_WEEKS.max} weeks`);
  }
  if (b.weekdays.length === 0) throw new ValidationError('day', 'Choose at least one day');
  if (b.weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7))
    throw new ValidationError('day', 'Day must be 1–7');
  if (!Number.isInteger(b.setsPerDay) || b.setsPerDay < 1) {
    throw new ValidationError('setsPerDay', 'Sets per day must be a positive whole number');
  }
  validateTest(b.test, 'test');
  if (b.retest) validateTest(b.retest, 'retest');
}

/** The person's running block on `day`, if any (at most one at a time). */
export async function activeBlockOf(db: WeekbeatDB, profileId: Id, day: IsoDate): Promise<PracticeBlock | undefined> {
  const all = await db.practiceBlocks.where('profileId').equals(profileId).toArray();
  return all.find((b) => blockActive(b, day));
}

/**
 * Starts a block. Refused while the plan rests (pause mode or the health check), and while another block runs:
 * one movement at a time.
 */
export async function startBlock(db: WeekbeatDB, b: Omit<PracticeBlock, 'id' | 'retest' | 'endedOn'>): Promise<Id> {
  validatePracticeBlock(b);
  return db.transaction('rw', db.profiles, db.practiceBlocks, async () => {
    const profile = await db.profiles.get(b.profileId);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    if (isPaused(profile, b.startOn)) throw new ValidationError('paused', 'No blocks while the plan rests');
    if (await activeBlockOf(db, b.profileId, b.startOn)) {
      throw new ValidationError('activeBlock', 'Another block is running');
    }
    const id = crypto.randomUUID();
    const weekdays = [...new Set(b.weekdays)].sort((x, y) => x - y);
    await db.practiceBlocks.add({ ...b, id, weekdays });
    return id;
  });
}

/** Records the retest, which finishes the block. */
export async function saveRetest(db: WeekbeatDB, id: Id, retest: PracticeTest): Promise<void> {
  validateTest(retest, 'retest');
  const block = await db.practiceBlocks.get(id);
  if (!block) throw new ValidationError('block', 'Unknown block');
  if (retest.on < block.startOn) throw new ValidationError('retest', 'Retest cannot be before the start');
  await db.practiceBlocks.update(id, { retest });
}

/** Ends a block early (e.g. stop on pain); its sets stay. */
export async function endBlock(db: WeekbeatDB, id: Id, on: IsoDate): Promise<void> {
  if (!ISO.test(on)) throw new ValidationError('endedOn', 'Day must be YYYY-MM-DD');
  await db.practiceBlocks.update(id, { endedOn: on });
}

/** "Satz erledigt": adds one set to a running block. Refused while the plan rests. */
export async function addPracticeSet(
  db: WeekbeatDB,
  set: { blockId: Id; at: IsoDateTime; reps?: number; source: string },
): Promise<Id> {
  if (set.reps !== undefined && (!Number.isInteger(set.reps) || set.reps < 1)) {
    throw new ValidationError('reps', 'Repetitions must be a positive whole number');
  }
  const day = set.at.slice(0, 10);
  return db.transaction('rw', db.profiles, db.practiceBlocks, db.practiceSets, async () => {
    const block = await db.practiceBlocks.get(set.blockId);
    if (!block || !blockActive(block, day)) throw new ValidationError('block', 'The block is not running');
    const profile = await db.profiles.get(block.profileId);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    if (isPaused(profile, day)) throw new ValidationError('paused', 'No blocks while the plan rests');
    const id = crypto.randomUUID();
    await db.practiceSets.add({ ...set, id, profileId: block.profileId });
    return id;
  });
}

/** Undoes a set (a tap by mistake). */
export async function removePracticeSet(db: WeekbeatDB, id: Id): Promise<void> {
  await db.practiceSets.delete(id);
}

type PathKind = 'long' | 'micro';
const kindOf = (pathId: Id): PathKind => pathById(pathId)?.kind ?? 'long';

/** The person's path of this kind right now, if any (a person walks one long and one micro path, #107). */
export async function activePathOf(
  db: WeekbeatDB,
  profileId: Id,
  kind: PathKind = 'long',
): Promise<PathEnrollment | undefined> {
  const all = await db.pathEnrollments.where('profileId').equals(profileId).toArray();
  return all.find((e) => !e.endedOn && kindOf(e.pathId) === kind);
}

/** Ends the person's active path of the path's kind the day before `on`; returns it if it is that same path. */
async function replaceActive(db: WeekbeatDB, profileId: Id, pathId: Id, on: IsoDate) {
  const current = await activePathOf(db, profileId, kindOf(pathId));
  if (current?.pathId === pathId && !current.coopId) return current;
  if (current) await db.pathEnrollments.update(current.id, { endedOn: addDays(on, -1) });
  return undefined;
}

/**
 * Starts walking a path from `on`. A person walks one long and one micro path at a time: the current one of the
 * same kind ends the day before (its progress stays derivable from its dates).
 */
export async function enrollPath(db: WeekbeatDB, profileId: Id, pathId: Id, on: IsoDate): Promise<Id> {
  if (!ISO.test(on)) throw new ValidationError('startedOn', 'Day must be YYYY-MM-DD');
  if (!pathId) throw new ValidationError('path', 'Choose a path');
  return db.transaction('rw', db.profiles, db.pathEnrollments, async () => {
    if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
    const same = await replaceActive(db, profileId, pathId, on);
    if (same) return same.id;
    const id = crypto.randomUUID();
    await db.pathEnrollments.add({ id, profileId, pathId, startedOn: on });
    return id;
  });
}

/**
 * Walks a path together (#107): every member of a cooperative household gets a row with one shared `coopId`, and
 * a step counts when every member meets it. Each member's current path of that kind ends the day before.
 */
export async function enrollCoopPath(db: WeekbeatDB, householdId: Id, pathId: Id, on: IsoDate): Promise<Id> {
  if (!ISO.test(on)) throw new ValidationError('startedOn', 'Day must be YYYY-MM-DD');
  if (!pathId) throw new ValidationError('path', 'Choose a path');
  return db.transaction('rw', db.households, db.pathEnrollments, async () => {
    const household = await db.households.get(householdId);
    if (!household) throw new ValidationError('household', 'Unknown household');
    if (household.gameMode !== 'cooperative' || household.memberIds.length < 2) {
      throw new ValidationError('coop', 'Walking a path together needs a cooperative household of two or more');
    }
    const coopId = crypto.randomUUID();
    for (const profileId of household.memberIds) {
      const current = await activePathOf(db, profileId, kindOf(pathId));
      if (current) await db.pathEnrollments.update(current.id, { endedOn: addDays(on, -1) });
      await db.pathEnrollments.add({ id: crypto.randomUUID(), profileId, pathId, startedOn: on, coopId });
    }
    return coopId;
  });
}

/**
 * Starts "Auffrischen" on a finished path (owner decision 01.12.2026): once per enrollment, from `on`. Whether
 * the path is finished and which step comes back is derived (core/paths `refresherOf`); the caller passes it.
 */
export async function startRefresher(db: WeekbeatDB, enrollmentId: Id, stepId: Id, on: IsoDate): Promise<void> {
  if (!ISO.test(on)) throw new ValidationError('startedOn', 'Day must be YYYY-MM-DD');
  await db.transaction('rw', db.pathEnrollments, async () => {
    const enrollment = await db.pathEnrollments.get(enrollmentId);
    if (!enrollment) throw new ValidationError('path', 'Unknown path enrollment');
    if (enrollment.refresher) throw new ValidationError('refresher', 'This path was already refreshed');
    if (!pathById(enrollment.pathId)?.steps.some((s) => s.id === stepId)) {
      throw new ValidationError('refresher', 'Step is not part of this path');
    }
    await db.pathEnrollments.update(enrollmentId, { refresher: { stepId, startedOn: on } });
  });
}

/** Stops walking the current path. */
export async function leavePath(db: WeekbeatDB, id: Id, on: IsoDate): Promise<void> {
  if (!ISO.test(on)) throw new ValidationError('endedOn', 'Day must be YYYY-MM-DD');
  await db.pathEnrollments.update(id, { endedOn: on });
}

/** Takes back that a path was left, unless another of its kind runs by now. */
export async function rejoinPath(db: WeekbeatDB, id: Id): Promise<void> {
  await db.transaction('rw', db.pathEnrollments, async () => {
    const e = await db.pathEnrollments.get(id);
    if (!e) throw new ValidationError('path', 'Unknown path enrollment');
    if (await activePathOf(db, e.profileId, kindOf(e.pathId))) return;
    // Dexie removes properties updated to undefined.
    await db.pathEnrollments.update(id, { endedOn: undefined });
  });
}
