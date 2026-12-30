import type { WeekbeatDB } from './db.ts';
import type { Id, LoggedActivity, PlannedSession } from './types.ts';

/**
 * Logs from several sources (check-in, the "done" tap, later Garmin and Health Connect) are merged into one session
 * before they count (concept doc → "Data model"). The session counts through one log, its primary; the others point
 * to it with `mergedIntoId` and are skipped by the planner, check-in limits and the value meter.
 */

function minutes(iso: string): number {
  const [y, mo, d, h, mi] = [0, 5, 8, 11, 14].map((i, k) => Number(iso.slice(i, i + (k === 0 ? 4 : 2))));
  return Date.UTC(y!, mo! - 1, d!, h!, mi!) / 60000;
}

/** Minutes between two sessions; 0 when they touch or overlap. */
export function gapMin(
  a: Pick<LoggedActivity, 'start' | 'durationMin'>,
  b: Pick<LoggedActivity, 'start' | 'durationMin'>,
): number {
  const [as, bs] = [minutes(a.start), minutes(b.start)];
  return Math.max(0, as - (bs + b.durationMin), bs - (as + a.durationMin));
}

/** Minutes two sessions have in common; 0 when they don't overlap. */
export function overlapMin(
  a: Pick<LoggedActivity, 'start' | 'durationMin'>,
  b: Pick<LoggedActivity, 'start' | 'durationMin'>,
): number {
  const [as, bs] = [minutes(a.start), minutes(b.start)];
  return Math.max(0, Math.min(as + a.durationMin, bs + b.durationMin) - Math.max(as, bs));
}

/**
 * Same person, overlapping time, not at two different places and not two different planned sessions. A micro session
 * never merges with a session (#107): it would vanish into it or turn it into a micro session.
 */
export function sameSession(a: LoggedActivity, b: LoggedActivity): boolean {
  if (!compatible(a, b)) return false;
  const [as, bs] = [minutes(a.start), minutes(b.start)];
  return as < bs + Math.max(b.durationMin, 1) && bs < as + Math.max(a.durationMin, 1);
}

/** Nothing but the time could keep the two apart. */
export function compatible(a: LoggedActivity, b: LoggedActivity): boolean {
  if (a.profileId !== b.profileId) return false;
  if (!!a.micro !== !!b.micro) return false;
  if (a.placeId && b.placeId && a.placeId !== b.placeId) return false;
  if (a.plannedSessionId && b.plannedSessionId && a.plannedSessionId !== b.plannedSessionId) return false;
  return true;
}

/** Recorded by a device or app (Garmin, Health Connect, …), not a tap in Weekbeat. */
const recorded = (source: string) => source !== 'manual' && !source.startsWith('checkin');

/**
 * The recording is a part of the session the person logged (#303), not a neighbour that only touches it: a run right
 * after the gym may overlap the ticked hour by minutes. The same activity, or at least half of it within the session.
 */
export function partOf(recording: LoggedActivity, own: LoggedActivity): boolean {
  if (!recorded(recording.source) || recorded(own.source) || !sameSession(recording, own)) return false;
  return recording.activityTypeId === own.activityTypeId || overlapMin(recording, own) * 2 >= recording.durationMin;
}

const byStart = (a: LoggedActivity, b: LoggedActivity) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id);

/**
 * The visit (a log at a place) counts the session, so check-in limits and the value meter see it; else the earliest,
 * and of two that start together the one of a planned session, which knows best what was done. A watch may have
 * recorded the session in parts (#303): then no part is the whole, and what the person logged counts.
 */
function primaryOf(group: readonly LoggedActivity[]): LoggedActivity {
  const sorted = [...group].sort(
    (a, b) =>
      a.start.localeCompare(b.start) || Number(!!b.plannedSessionId) - Number(!!a.plannedSessionId) || byStart(a, b),
  );
  const watch = group.filter((l) => recorded(l.source));
  const inParts = watch.some((a) => watch.some((b) => a.id < b.id && !sameSession(a, b)));
  return sorted.find((l) => l.placeId) ?? (inParts ? sorted.find((l) => !recorded(l.source)) : undefined) ?? sorted[0]!;
}

/**
 * The logs of the person that are the same session as `log`: those of the session it shares the most time with, where
 * overlapping any of its logs is enough. What the person logged also collects every recording that is a part of it
 * (#303). Two sessions the person logged are never joined through a recording that touches both.
 */
function groupFor(own: readonly LoggedActivity[], log: LoggedActivity): LoggedActivity[] {
  const candidates = own
    .filter((l) => !l.mergedIntoId)
    .sort(byStart)
    .map((primary) => [primary, ...own.filter((l) => l.mergedIntoId === primary.id)])
    .filter((g) => g.some((l) => sameSession(l, log)) && g.every((l) => compatible(l, log)))
    .map((logs) => ({ logs, shared: Math.max(...logs.map((l) => overlapMin(l, log))) }))
    // Stable: of equals the earliest.
    .sort((a, b) => b.shared - a.shared)
    .map((c) => c.logs);
  if (recorded(log.source)) return candidates[0] ?? [];
  const onlyRecorded = (g: readonly LoggedActivity[]) => g.every((l) => recorded(l.source));
  const group = [...(candidates.find((g) => !onlyRecorded(g)) ?? candidates[0] ?? [])];
  for (const g of candidates) {
    if (group.includes(g[0]!) || !onlyRecorded(g) || !g.some((l) => partOf(l, log))) continue;
    if (g.every((l) => group.every((o) => compatible(l, o)))) group.push(...g);
  }
  return group;
}

/**
 * Saves a log and merges it with the person's logs of the same session, if there are any. Call inside a
 * read-write transaction on `loggedActivities`. Returns the log as saved.
 */
export async function addLog(db: WeekbeatDB, log: LoggedActivity): Promise<LoggedActivity> {
  const own = await db.loggedActivities.where('profileId').equals(log.profileId).toArray();
  const same = groupFor(own, log);
  if (same.length === 0) {
    await db.loggedActivities.add(log);
    return log;
  }
  await saveGroup(db, [...same, log]);
  return (await db.loggedActivities.get(log.id))!;
}

/** Saves logs as one session: it counts through its primary, the others point to it. */
export async function saveGroup(db: WeekbeatDB, group: readonly LoggedActivity[]): Promise<void> {
  const primary = primaryOf(group);
  const plannedSessionId = group.find((l) => l.plannedSessionId)?.plannedSessionId;
  for (const l of group) {
    const next: LoggedActivity =
      l.id === primary.id
        ? { ...l, mergedIntoId: undefined, ...(plannedSessionId ? { plannedSessionId } : {}) }
        : { ...l, mergedIntoId: primary.id };
    await db.loggedActivities.put(next);
  }
}

export interface MergedSession {
  /** The log the session counts through. */
  primary: LoggedActivity;
  /** Every log of the session, the primary first. */
  logs: LoggedActivity[];
  /** Distinct sources, e.g. ["checkin:wellpass", "manual"]. */
  sources: string[];
  /** A visit at a place (a check-in). */
  visit: boolean;
  /** A coach-plan workout (a planned programme session) or a workout recorded by a device or app. */
  workout: boolean;
  /** Visit and workout in one session (e.g. Wellpass check-in + Freeletics workout): the game's combo. */
  combo: boolean;
}

/**
 * Sessions as the game will count them: one per primary log, with its merged logs. Derived, never stored.
 * `planned` tells which logs belong to a programme session (e.g. a Freeletics Coach day). Micro sessions (#107)
 * are not sessions: they count only toward weekly minutes and micro path goals, read from the logs directly.
 */
export function mergedSessions(
  logs: readonly LoggedActivity[],
  planned: readonly PlannedSession[] = [],
): MergedSession[] {
  const programmeSession = new Set(planned.filter((s) => s.programmeId).map((s) => s.id));
  return logs
    .filter((l) => !l.mergedIntoId && !l.micro)
    .sort(byStart)
    .map((primary) => {
      const all = [primary, ...logs.filter((l) => l.mergedIntoId === primary.id).sort(byStart)];
      const visit = all.some((l) => l.placeId);
      const workout = all.some(
        (l) => recorded(l.source) || (l.plannedSessionId !== undefined && programmeSession.has(l.plannedSessionId)),
      );
      return {
        primary,
        logs: all,
        sources: [...new Set(all.map((l) => l.source))],
        visit,
        workout,
        combo: visit && workout,
      };
    });
}

/**
 * Kilometres of a session: its logs are the same outing, so the longest distance one of them knows. Parts that one
 * source recorded one after the other (#303) add up; two devices recording at the same time don't.
 */
export function distanceOf(
  logs: readonly Pick<LoggedActivity, 'distanceKm' | 'start' | 'durationMin' | 'source'>[],
): number | undefined {
  const known = logs
    .filter((l) => l.distanceKm !== undefined)
    .map((l) => ({ source: l.source, from: minutes(l.start), to: minutes(l.start) + l.durationMin, km: l.distanceKm! }))
    .sort((a, b) => a.from - b.from);
  // The farthest way through parts that don't overlap, ending with each log.
  const upTo: number[] = [];
  known.forEach((l, i) => {
    const before = known.slice(0, i).map((o, j) => (o.source === l.source && o.to <= l.from ? upTo[j]! : 0));
    upTo.push(l.km + Math.max(0, ...before));
  });
  return known.length > 0 ? Math.round(Math.max(...upTo) * 100) / 100 : undefined;
}

/** The merged session a planned session was logged as, if any. */
export function sessionOfPlanned(sessions: readonly MergedSession[], plannedId: Id): MergedSession | undefined {
  return sessions.find((s) => s.logs.some((l) => l.plannedSessionId === plannedId));
}
