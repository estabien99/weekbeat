import type { WeekbeatDB } from './db.ts';
import { addLog } from './merge.ts';
import { ValidationError } from './repo.ts';
import type { Id, LoggedActivity } from './types.ts';

/**
 * Corrections to logged activities (looking back at past weeks, issue #65). Only logs made in Weekbeat (the "done"
 * tap, a manual entry, a check-in) can be changed or removed; a device or app recording stays as it came. A log is
 * merged with others of the same session (merge.ts), so a correction takes its whole group apart and merges the
 * rest again: the session then counts as the corrected logs say.
 */

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export interface LogCorrection {
  activityTypeId: Id;
  /** Local date and time, YYYY-MM-DDTHH:mm. */
  start: string;
  durationMin: number;
}

/** Logs made in Weekbeat itself: a manual entry, the "done" tap or a check-in. */
export function correctable(l: Pick<LoggedActivity, 'source'>): boolean {
  return l.source === 'manual' || l.source.startsWith('checkin');
}

async function groupOf(db: WeekbeatDB, log: LoggedActivity): Promise<LoggedActivity[]> {
  const primaryId = log.mergedIntoId ?? log.id;
  const primary = await db.loggedActivities.get(primaryId);
  const members = await db.loggedActivities.where('profileId').equals(log.profileId).toArray();
  return [...(primary ? [primary] : []), ...members.filter((l) => l.mergedIntoId === primaryId)];
}

/**
 * Takes a merged group apart and merges `keep` again, in start order, so the result doesn't depend on ids. Logs of
 * the group not in `keep` are gone afterwards.
 */
async function remerge(
  db: WeekbeatDB,
  group: readonly LoggedActivity[],
  keep: readonly LoggedActivity[],
): Promise<void> {
  await db.loggedActivities.bulkDelete(group.map((l) => l.id));
  const sorted = [...keep].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  for (const l of sorted) await addLog(db, { ...l, mergedIntoId: undefined });
}

/**
 * When no log of a planned session is left, the session did not happen: a done session becomes missed, so the
 * week shows what really happened and the planner can offer it again.
 */
async function reopenIfUnlogged(db: WeekbeatDB, plannedSessionId: Id | undefined): Promise<void> {
  if (!plannedSessionId) return;
  const left = await db.loggedActivities.where('plannedSessionId').equals(plannedSessionId).count();
  const s = await db.plannedSessions.get(plannedSessionId);
  if (left === 0 && s?.status === 'done') await db.plannedSessions.update(s.id, { status: 'missed' });
}

async function editable(db: WeekbeatDB, id: Id): Promise<LoggedActivity> {
  const log = await db.loggedActivities.get(id);
  if (!log) throw new ValidationError('log', 'Unknown log');
  if (!correctable(log)) throw new ValidationError('log', 'Recorded by a device or app; it cannot be changed here');
  return log;
}

/** Changes a log's activity, time and length; the log is merged again with whatever it now overlaps. */
export async function correctLog(db: WeekbeatDB, id: Id, c: LogCorrection): Promise<void> {
  if (!LOCAL_DATE_TIME.test(c.start)) throw new ValidationError('time', 'Start must be YYYY-MM-DDTHH:mm');
  if (!Number.isInteger(c.durationMin) || c.durationMin < 1) {
    throw new ValidationError('durationMin', 'Duration must be a positive whole number of minutes');
  }
  if (!c.activityTypeId.trim()) throw new ValidationError('activity', 'Choose an activity');
  await db.transaction('rw', db.loggedActivities, db.plannedSessions, async () => {
    const log = await editable(db, id);
    const group = await groupOf(db, log);
    await remerge(
      db,
      group,
      group.filter((l) => l.id !== id),
    );
    await addLog(db, { ...log, ...c, mergedIntoId: undefined });
  });
}

/** Removes a wrong log; the rest of its session stays merged, and a done session with no log left becomes missed. */
export async function removeLog(db: WeekbeatDB, id: Id): Promise<void> {
  await db.transaction('rw', db.loggedActivities, db.plannedSessions, async () => {
    const log = await editable(db, id);
    const group = await groupOf(db, log);
    await remerge(
      db,
      group,
      group.filter((l) => l.id !== id),
    );
    await reopenIfUnlogged(db, log.plannedSessionId);
  });
}
