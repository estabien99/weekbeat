import { mergedSessions, type Id, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { meansOf } from '../connectors/freeletics-coach/coach.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { DAYS_BACK, isRecording, localDaysBack } from './coachDone.ts';

/**
 * "War das deine Einheit?" (#230): a watch recorded something like the planned session on the same day, but not
 * clearly it (another time, or at a place), so the person says. Freeletics sessions have their own question.
 */
export interface RecordedQuestion {
  session: PlannedSession;
  recording: LoggedActivity;
}

export const answerKey = (q: RecordedQuestion) => `${q.session.id}|${q.recording.id}`;

const categoryOf = (id: Id) => activityCatalogue.find((a) => a.id === id)?.category;
/** Close enough to ask; only the person decides. */
const alike = (a: Id, b: Id) => a === b || (categoryOf(a) !== undefined && categoryOf(a) === categoryOf(b));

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
    .flatMap((m) => m.logs.filter(isRecording));
  const open = planned
    .filter((s) => s.status === 'accepted' && meansOf(s) !== 'coach' && s.start.slice(0, 10) >= since)
    .sort((a, b) => b.start.localeCompare(a.start));
  for (const session of open) {
    const recording = free
      .filter(
        (l) =>
          l.start.slice(0, 10) === session.start.slice(0, 10) &&
          alike(l.activityTypeId, session.activityTypeId) &&
          !answered.has(answerKey({ session, recording: l })),
      )
      .sort((a, b) => b.durationMin - a.durationMin || a.id.localeCompare(b.id))[0];
    if (recording) return { session, recording };
  }
  return undefined;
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
export function rememberNo(key: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...readAnswers(), key].slice(-KEPT)));
  } catch {
    // Without storage it is asked again next time.
  }
}
