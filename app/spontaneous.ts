import {
  OWN_WHY,
  addOwnSession,
  completeSession,
  correctable,
  logActivity,
  mergedSessions,
  removeLog,
  removeSession,
  toIsoDate,
  type Id,
  type IsoDate,
  type IsoDateTime,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
  type WeekbeatDB,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { isRecording, localDaysBack } from './coachDone.ts';
import { oneOfEach, sameFamily } from './families.ts';
import { localIso } from './otherWeek.ts';

/** "Spontan etwas vor?" (#381): a sport put into the week with one tap, and taken out again with one. */

export type When = 'today' | 'tomorrow' | 'done';

/** What one tap offers; the rest is in the list behind "another sport". */
const SHOWN = 6;

/** The sports to tap: what the person did on their own lately comes first, then their sports. */
export function quickSports(
  profile: Pick<Profile, 'hobbies'>,
  logs: readonly LoggedActivity[],
  sessions: readonly PlannedSession[],
): Id[] {
  const own = [
    ...logs.filter((l) => !l.micro && !l.plannedSessionId && !l.mergedIntoId),
    ...sessions.filter((s) => s.why.de === OWN_WHY.de && !s.workout),
  ].sort((a, b) => b.start.localeCompare(a.start));
  const ids = [...new Set([...own.map((x) => x.activityTypeId), ...profile.hobbies])];
  const known = ids.flatMap((id) => activityCatalogue.find((a) => a.id === id) ?? []);
  return oneOfEach(known)
    .slice(0, SHOWN)
    .map((a) => a.id);
}

/** The same sport that waits on that day already, so it is not put in twice. */
export const plannedThat = (
  sessions: readonly PlannedSession[],
  activityTypeId: Id,
  date: IsoDate,
): PlannedSession | undefined =>
  sessions
    .filter((s) => s.status === 'accepted' && s.start.startsWith(date) && sameFamily(s.activityTypeId, activityTypeId))
    .sort((a, b) => a.start.localeCompare(b.start))[0];

const MIN = 60_000;
const QUARTER = 15;

/** When something that is just over began; it stays on today. */
export function justEnded(now: Date, durationMin: number): IsoDateTime {
  const start = new Date(now.getTime() - durationMin * MIN);
  return toIsoDate(start) === toIsoDate(now) ? localIso(start) : `${toIsoDate(now)}T00:00`;
}

/** The time found for today, or the next quarter of an hour when that is over already (late in the evening). */
export function notOver(time: string, now: Date): string {
  const at = now.getHours() * 60 + now.getMinutes();
  if (Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) >= at) return time;
  const next = Math.min(Math.ceil(at / QUARTER) * QUARTER, 24 * 60 - 1);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(next / 60))}:${two(next % 60)}`;
}

export interface PutIn {
  /** The session or log it became. */
  id: Id;
  /** A planned session was ticked off instead of logging it next to the plan. */
  ticked?: true;
  undo: () => Promise<void>;
}

/** Puts a session into the week, or logs one that is over. */
export async function putIn(
  db: WeekbeatDB,
  profileId: Id,
  entry: { activityTypeId: Id; start: IsoDateTime; durationMin: number },
  over: boolean,
): Promise<PutIn> {
  if (over) {
    const log = await logActivity(db, { profileId, ...entry });
    return { id: log.id, undo: () => removeLog(db, log.id) };
  }
  const session = await addOwnSession(db, profileId, entry);
  return { id: session.id, undo: () => removeSession(db, session.id) };
}

/** It was in the plan for today: the session is done, as planned or, when that is not over yet, until just now. */
export async function tickOff(db: WeekbeatDB, s: PlannedSession, now: Date): Promise<PutIn> {
  const end = new Date(new Date(s.start).getTime() + s.durationMin * MIN);
  await completeSession(db, s.id, end > now ? { start: justEnded(now, s.durationMin) } : {});
  return {
    id: s.id,
    ticked: true,
    undo: async () => {
      const logs = await db.loggedActivities.where('plannedSessionId').equals(s.id).toArray();
      for (const l of logs) if (correctable(l)) await removeLog(db, l.id);
      await db.plannedSessions.put(s);
    },
  };
}

/** So far back a recording is still news; an older one has settled in the week. */
const RECORDED_DAYS = 1;

/** The latest session of this week that only a watch or an app knows: nobody planned it, and nobody was asked. */
export function unplannedRecording(
  logs: readonly LoggedActivity[],
  weekStart: IsoDate,
  now: Date,
  answered: ReadonlySet<string>,
): LoggedActivity | undefined {
  const since = [weekStart, localDaysBack(now, RECORDED_DAYS)].sort().at(-1)!;
  return mergedSessions(logs)
    .filter(
      (m) =>
        m.primary.start >= since &&
        m.logs.every((l) => isRecording(l) && !l.plannedSessionId) &&
        !answered.has(fitKey(m.primary.id)),
    )
    .at(-1)?.primary;
}

/** Kept with the other answers on this device. */
export const fitKey = (id: Id) => `fit|${id}`;
