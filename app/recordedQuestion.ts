import {
  completeSession,
  distanceOf,
  mergedSessions,
  overlapMin,
  type Id,
  type LoggedActivity,
  type PlannedSession,
  type WeekbeatDB,
} from '../core/index.ts';
import { meansOf } from '../connectors/freeletics-coach/coach.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { DAYS_BACK, isRecording, localDaysBack } from './coachDone.ts';

/**
 * "War das deine Einheit?" (#230, #288): a watch recorded something like the planned session on the same day, or the
 * person logged it by hand, but not clearly it (another time, or at a place), so the person says. Freeletics sessions have their own question.
 */
export interface RecordedQuestion {
  session: PlannedSession;
  /** Recorded by a watch or an app, or logged by hand. */
  recording: LoggedActivity;
  /** Everything one answer covers, by start: a watch may have recorded the session in several parts (#303). */
  parts: LoggedActivity[];
}

const keyOf = (session: PlannedSession, l: LoggedActivity) => `${session.id}|${l.id}`;
export const answerKey = (q: RecordedQuestion) => keyOf(q.session, q.recording);
/** A no is about every part, so none of them is asked about on its own. */
export const answerKeys = (q: RecordedQuestion) => q.parts.map((l) => keyOf(q.session, l));

const at = (l: Pick<LoggedActivity, 'start'>) => new Date(l.start).getTime() / 60_000;
const endOf = (l: Pick<LoggedActivity, 'start' | 'durationMin'>) => at(l) + l.durationMin;
/** A longer break between two recordings makes them two outings. The person sees the parts and decides. */
const BREAK_MIN = 60;

/** The recording with the ones just before and after it, by start. */
function partsAround(recording: LoggedActivity, others: readonly LoggedActivity[]): LoggedActivity[] {
  if (!isRecording(recording)) return [recording];
  const parts = [recording];
  let left = others.filter((l) => l.id !== recording.id && isRecording(l));
  for (;;) {
    const from = Math.min(...parts.map(at));
    const to = Math.max(...parts.map(endOf));
    const near = left.filter((l) => at(l) <= to + BREAK_MIN && endOf(l) >= from - BREAK_MIN);
    if (near.length === 0) return parts.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    parts.push(...near);
    left = left.filter((l) => !near.includes(l));
  }
}

/** From the first part's start to the last one's end, breaks included. */
export function spanOf(parts: readonly LoggedActivity[]): { start: string; end: string; durationMin: number } {
  const first = parts.reduce((a, b) => (at(b) < at(a) ? b : a));
  const to = Math.max(...parts.map(endOf));
  const end = new Date(to * 60_000);
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    start: first.start.slice(0, 16),
    end: `${two(end.getHours())}:${two(end.getMinutes())}`,
    durationMin: Math.round(to - at(first)),
  };
}

const categoryOf = (id: Id) => activityCatalogue.find((a) => a.id === id)?.category;
/** Close enough to ask; only the person decides. */
const alike = (a: Id, b: Id) => a === b || (categoryOf(a) !== undefined && categoryOf(a) === categoryOf(b));

const COUNTS = new Set<PlannedSession['status']>(['accepted', 'done']);

/** The latest open session with a recording that may be it, without the pairs already answered with no. */
export function recordedQuestion(
  planned: readonly PlannedSession[],
  logs: readonly LoggedActivity[],
  now: Date,
  answered: ReadonlySet<string> = new Set(),
): RecordedQuestion | undefined {
  const since = localDaysBack(now, DAYS_BACK);
  const free = mergedSessions(logs)
    .filter((m) => !m.logs.some((l) => l.plannedSessionId))
    .flatMap((m) => m.logs)
    // A check-in at a place has its own way to the plan.
    .filter((l) => !l.source.startsWith('checkin'));
  const open = planned
    .filter((s) => s.status === 'accepted' && meansOf(s) !== 'coach' && s.start.slice(0, 10) >= since)
    .sort((a, b) => b.start.localeCompare(a.start));
  for (const session of open) {
    const maybe = free
      .filter(
        (l) =>
          l.start.slice(0, 10) === session.start.slice(0, 10) &&
          alike(l.activityTypeId, session.activityTypeId) &&
          !answered.has(keyOf(session, l)),
      )
      .sort((a, b) => b.durationMin - a.durationMin || a.id.localeCompare(b.id));
    const recording = maybe[0];
    if (!recording) continue;
    // A recording made during another planned session is no part of this one.
    const elsewhere = (l: LoggedActivity) =>
      planned.some((s) => s.id !== session.id && COUNTS.has(s.status) && overlapMin(s, l) > overlapMin(session, l));
    return {
      session,
      recording,
      parts: partsAround(
        recording,
        maybe.filter((l) => !elsewhere(l)),
      ),
    };
  }
  return undefined;
}

/**
 * Yes: the session is done the way it was recorded, all parts of it, with the kilometres that were really covered.
 * The recordings keep their own kilometres.
 */
export async function takeRecording(
  db: WeekbeatDB,
  { session, parts }: Pick<RecordedQuestion, 'session' | 'parts'>,
): Promise<void> {
  const { start, durationMin } = spanOf(parts);
  await completeSession(db, session.id, { start, durationMin });
  const distanceKm = distanceOf(parts);
  if (distanceKm !== undefined)
    await db.loggedActivities
      .where('plannedSessionId')
      .equals(session.id)
      .filter((l) => !isRecording(l))
      .modify({ distanceKm });
}

const KEY = 'weekbeat.notThatSession';
/** Enough for the few days asked about. */
const KEPT = 20;

/** The noes, on this device only: a convenience, not part of the data. */
export function readAnswers(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function rememberNo(keys: readonly string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...readAnswers(), ...keys].slice(-KEPT)));
  } catch {
    // Without storage it is asked again next time.
  }
}
