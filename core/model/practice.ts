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

/** The person's path right now, if any. */
export async function activePathOf(db: WeekbeatDB, profileId: Id): Promise<PathEnrollment | undefined> {
  const all = await db.pathEnrollments.where('profileId').equals(profileId).toArray();
  return all.find((e) => !e.endedOn);
}

/**
 * Starts walking a path from `on`. A person walks one path at a time: the current one ends the day before
 * (its progress stays derivable from its dates).
 */
export async function enrollPath(db: WeekbeatDB, profileId: Id, pathId: Id, on: IsoDate): Promise<Id> {
  if (!ISO.test(on)) throw new ValidationError('startedOn', 'Day must be YYYY-MM-DD');
  if (!pathId) throw new ValidationError('path', 'Choose a path');
  return db.transaction('rw', db.profiles, db.pathEnrollments, async () => {
    if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
    const current = await activePathOf(db, profileId);
    if (current?.pathId === pathId) return current.id;
    if (current) await db.pathEnrollments.update(current.id, { endedOn: addDays(on, -1) });
    const id = crypto.randomUUID();
    await db.pathEnrollments.add({ id, profileId, pathId, startedOn: on });
    return id;
  });
}

/** Stops walking the current path. */
export async function leavePath(db: WeekbeatDB, id: Id, on: IsoDate): Promise<void> {
  if (!ISO.test(on)) throw new ValidationError('endedOn', 'Day must be YYYY-MM-DD');
  await db.pathEnrollments.update(id, { endedOn: on });
}
