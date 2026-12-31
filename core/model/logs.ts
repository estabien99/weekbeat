import type { WeekbeatDB } from './db.ts';
import { addLog, compatible, gapMin, overlapMin, partOf, saveGroup } from './merge.ts';
import { validDistance } from './goals.ts';
import { ValidationError } from './repo.ts';
import type { Id, LoggedActivity, PlannedSession } from './types.ts';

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
  /** Kilometres; undefined clears them. */
  distanceKm?: number;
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
  if (!validDistance(c.distanceKm)) throw new ValidationError('distanceKm', 'Distance must be above 0 km');
  if (!c.activityTypeId.trim()) throw new ValidationError('activity', 'Choose an activity');
  await db.transaction('rw', db.loggedActivities, db.plannedSessions, async () => {
    const log = await editable(db, id);
    const group = await groupOf(db, log);
    await remerge(
      db,
      group,
      group.filter((l) => l.id !== id),
    );
    await addLog(db, { ...log, ...c, distanceKm: c.distanceKm, mergedIntoId: undefined });
    for (const day of new Set([log.start.slice(0, 10), c.start.slice(0, 10)])) {
      await collectParts(db, log.profileId, day);
    }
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
    await collectParts(db, log.profileId, log.start.slice(0, 10));
  });
}

/** Ways a watch may name the same outing: a planned mountain bike ride is often recorded as just "Ride" (#230). */
const OUTINGS: readonly (readonly Id[])[] = [
  ['mtb', 'cycling', 'cycling-easy', 'e-bike'],
  ['jogging', 'trail-running'],
  ['brisk-walking', 'nordic-walking', 'hiking', 'day-hike', 'trekking'],
];

/** Both are rides, both runs or both walks. Other sports are no outing. */
export const sameOuting = (a: Id, b: Id): boolean => OUTINGS.some((o) => o.includes(a) && o.includes(b));

/** A watch has one word for all climbing, so a bouldering session may be recorded as rope climbing (#303). */
const CLIMBING: readonly Id[] = ['bouldering', 'sport-climbing'];
/** Workouts against the clock under their different names: a watch may know only "HIIT" where the plan says AMRAP (#365). */
export const INTERVAL_WORKOUTS: readonly Id[] = ['hiit', 'hiit-moderate', 'amrap', 'emom', 'tabata'];
/** Two names for the same training. */
const sameWorkout = (a: Id, b: Id): boolean =>
  [CLIMBING, INTERVAL_WORKOUTS].some((o) => o.includes(a) && o.includes(b));
/** So close before or after a session a short recording of the same sport is still a part of it. */
const NEAR_MIN = 30;

/**
 * Short recordings of the day that stand alone although they belong to a session the person logged: the log may cover
 * only one of the parts, or a part lies just outside it (#303). They are the same sport, near the logged or planned
 * time, and at most half as long as the session. Rides, runs and walks stay on their own: their minutes and kilometres
 * would be lost. Call inside a read-write transaction on `loggedActivities` and `plannedSessions`.
 */
export async function collectParts(db: WeekbeatDB, profileId: Id, day: string): Promise<void> {
  const logs = await db.loggedActivities
    .where('profileId')
    .equals(profileId)
    .filter((l) => l.start.startsWith(day) && !l.micro)
    .toArray();
  const inGroup = new Set(logs.map((l) => l.mergedIntoId));
  const alone = logs.filter((l) => !correctable(l) && !l.mergedIntoId && !l.plannedSessionId && !inGroup.has(l.id));
  const own = logs.filter(correctable);
  if (alone.length === 0 || own.length === 0) return;
  const planned = await db.plannedSessions
    .where('profileId')
    .equals(profileId)
    .filter((s) => s.start.startsWith(day) && (s.status === 'accepted' || s.status === 'done'))
    .toArray();
  const times = new Map<Id, Pick<LoggedActivity, 'start' | 'durationMin'>[]>();
  for (const o of own) {
    const s = planned.find((x) => x.id === o.plannedSessionId);
    // The planned time says something only when the session was done around then.
    times.set(o.id, s && overlapMin(s, o) > 0 ? [o, s] : [o]);
  }
  for (const l of alone) {
    const sameSport = (o: Pick<LoggedActivity, 'activityTypeId'>) =>
      (o.activityTypeId === l.activityTypeId && !sameOuting(o.activityTypeId, l.activityTypeId)) ||
      sameWorkout(o.activityTypeId, l.activityTypeId);
    // Made during another planned session, it belongs to that one.
    const elsewhere = (o: LoggedActivity) =>
      planned.some((s) => s.id !== o.plannedSessionId && sameSport(s) && overlapMin(s, l) > 0);
    const nearest = own
      .filter((o) => sameSport(o) && compatible(o, l) && !elsewhere(o))
      .map((o) => ({ o, at: times.get(o.id)! }))
      .filter(({ at }) => l.durationMin * 2 <= Math.max(...at.map((x) => x.durationMin)))
      .map(({ o, at }) => ({ o, gap: Math.min(...at.map((x) => gapMin(x, l))) }))
      .filter((x) => x.gap <= NEAR_MIN)
      .sort((a, b) => a.gap - b.gap || a.o.start.localeCompare(b.o.start))[0];
    if (nearest) await saveGroup(db, [...(await groupOf(db, (await db.loggedActivities.get(nearest.o.id))!)), l]);
  }
}

/**
 * The accepted session without a place that the recording clearly is: a coach session (for a recording of one of the
 * `coachTypes`), an interval workout (#365) or a ride, run or walk recorded as one. It covers most of the planned time, and no other session or
 * log of the person shares as much time with it. A recording can't be corrected in the app, so an unclear one
 * completes nothing; the person is asked instead. So is one of several parts of a ride, run or walk (#303): `batch`
 * is what came with it.
 */
async function plannedSessionOf(
  db: WeekbeatDB,
  l: LoggedActivity,
  coachTypes: ReadonlySet<Id>,
  batch: readonly LoggedActivity[],
): Promise<PlannedSession | undefined> {
  if (l.micro || l.plannedSessionId) return undefined;
  const planned = (await db.plannedSessions.where('profileId').equals(l.profileId).toArray()).filter(
    (s) => s.status === 'accepted' || s.status === 'done',
  );
  const logs = (await db.loggedActivities.where('profileId').equals(l.profileId).toArray()).filter((o) => !o.micro);
  return planned.find((s) => {
    if (s.status !== 'accepted' || s.workout || s.placeId) return false;
    // A day of the person's own plan can be any sport; only a strength day is what the watch calls strength.
    const strength = s.planDay ? coachTypes.has(s.activityTypeId) : !!(s.programmeId || s.coachId);
    const coached = strength && coachTypes.has(l.activityTypeId);
    const intervals = INTERVAL_WORKOUTS.includes(s.activityTypeId) && INTERVAL_WORKOUTS.includes(l.activityTypeId);
    if (!coached && !intervals && !sameOuting(s.activityTypeId, l.activityTypeId)) return false;
    const otherPart = (o: LoggedActivity) =>
      o.profileId === l.profileId &&
      sameOuting(o.activityTypeId, s.activityTypeId) &&
      overlapMin(o, s) > 0 &&
      o.id !== l.id &&
      overlapMin(o, l) === 0;
    if (batch.some(otherPart)) return false;
    const shared = overlapMin(s, l);
    return shared * 2 > s.durationMin && [...planned, ...logs].every((o) => o.id === s.id || overlapMin(o, l) < shared);
  });
}

/**
 * A recording that stands alone although it is a part of a session the person logged (left alone before #303) joins
 * it. Everything else stays as it is.
 */
async function joinIfPart(db: WeekbeatDB, id: Id): Promise<void> {
  const l = await db.loggedActivities.get(id);
  if (!l || l.mergedIntoId || l.micro || correctable(l)) return;
  const own = await db.loggedActivities.where('profileId').equals(l.profileId).toArray();
  if (own.some((o) => o.mergedIntoId === l.id) || !own.some((o) => partOf(l, o))) return;
  await db.loggedActivities.delete(l.id);
  await addLog(db, l);
}

/**
 * Adds logs recorded by a device or app (Garmin via intervals.icu, #128) and merges each with the person's log of the
 * same session. A recording already logged for the person (same `sourceRef`) is skipped, so syncing twice logs it
 * once; it only gets its kilometres when it had none yet (#210) and joins the session it is a part of (#303). Returns how many were added.
 *
 * A recording that clearly is an accepted coach session (#198) or a planned ride, run or walk (#230) completes it
 * (`plannedSessionOf`): it is done, without asking, and counts as the planned activity, as when tapped (a watch often
 * only says "strength" or "ride"). A session at a place stays open, because only the person knows whether it was a
 * visit there.
 */
export async function addRecordedLogs(
  db: WeekbeatDB,
  logs: readonly LoggedActivity[],
  coachTypes: ReadonlySet<Id> = new Set(),
): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.loggedActivities, db.plannedSessions, async () => {
    const known = new Map<string, LoggedActivity>();
    for (const profileId of new Set(logs.map((l) => l.profileId))) {
      for (const l of await db.loggedActivities.where('profileId').equals(profileId).toArray()) {
        if (l.sourceRef) known.set(`${profileId}|${l.sourceRef}`, l);
      }
    }
    const sorted = [...logs].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    for (const l of sorted) {
      if (correctable(l)) throw new ValidationError('log', 'Only device or app recordings come in this way');
      const key = l.sourceRef ? `${l.profileId}|${l.sourceRef}` : '';
      const before = known.get(key);
      if (before) {
        if (before.distanceKm === undefined && l.distanceKm !== undefined)
          await db.loggedActivities.update(before.id, { distanceKm: l.distanceKm });
        await joinIfPart(db, before.id);
        continue;
      }
      if (key) known.set(key, l);
      const session = await plannedSessionOf(db, l, coachTypes, logs);
      await addLog(db, {
        ...l,
        mergedIntoId: undefined,
        ...(session ? { plannedSessionId: session.id, activityTypeId: session.activityTypeId } : {}),
      });
      if (session) await db.plannedSessions.update(session.id, { status: 'done' });
      added++;
    }
    const days = new Map(sorted.map((l) => [`${l.profileId}|${l.start.slice(0, 10)}`, l]));
    for (const l of days.values()) await collectParts(db, l.profileId, l.start.slice(0, 10));
  });
  return added;
}

/**
 * Removes the person's recordings whose `sourceRef` starts with `refPrefix` (e.g. everything synced from
 * intervals.icu); the rest of each session stays and is merged again. Returns how many were removed.
 */
export async function removeRecordedLogs(db: WeekbeatDB, profileId: Id, refPrefix: string): Promise<number> {
  if (!refPrefix) throw new ValidationError('log', 'A source prefix is needed');
  let removed = 0;
  await db.transaction('rw', db.loggedActivities, db.plannedSessions, async () => {
    const own = await db.loggedActivities.where('profileId').equals(profileId).toArray();
    const gone = own.filter((l) => !correctable(l) && l.sourceRef?.startsWith(refPrefix));
    const goneIds = new Set(gone.map((l) => l.id));
    const groups = new Set(gone.map((l) => l.mergedIntoId ?? l.id));
    for (const primaryId of groups) {
      const group = own.filter((l) => l.id === primaryId || l.mergedIntoId === primaryId);
      await remerge(
        db,
        group,
        group.filter((l) => !goneIds.has(l.id)),
      );
    }
    removed = gone.length;
    for (const plannedId of new Set(gone.map((l) => l.plannedSessionId))) await reopenIfUnlogged(db, plannedId);
  });
  return removed;
}
