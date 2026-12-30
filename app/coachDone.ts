import { mergedSessions, sameSession, toIsoDate, type LoggedActivity, type PlannedSession } from '../core/index.ts';
import { COACH_RECORDING, meansOf } from '../connectors/freeletics-coach/coach.ts';

/**
 * The one question after a Freeletics day (#198): done, and how long? Freeletics tells Weekbeat nothing, so the
 * person does, with one tap. Pure; `CoachDoneCard` shows it on Heute.
 */

/** Yesterday and the day before are still asked about; older ones are left to the week view. */
export const DAYS_BACK = 2;
/** So many of the latest Freeletics sessions make the usual length. */
const RECENT = 5;
/** How far back the app looks for them. */
export const USUAL_DAYS = 60;

export interface CoachQuestion {
  session: PlannedSession;
  /** The length to start from: the usual one, else the planned one. */
  minutes: number;
  /** A device's strength recording of that day that no planned session has yet; it may be this session. */
  recording?: LoggedActivity;
}

export const isRecording = (l: LoggedActivity) => l.source !== 'manual' && !l.source.startsWith('checkin');

export function localDaysBack(now: Date, days: number): string {
  return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

/** The middle length of the latest Freeletics sessions; undefined before the first one. */
export function usualMinutes(planned: readonly PlannedSession[], logs: readonly LoggedActivity[]): number | undefined {
  const coach = new Set(planned.filter((s) => meansOf(s) === 'coach').map((s) => s.id));
  const lengths = mergedSessions(logs)
    .filter((m) => m.logs.some((l) => l.plannedSessionId !== undefined && coach.has(l.plannedSessionId)))
    .slice(-RECENT)
    // What a device measured says more than what was tapped, unless it recorded only parts (#303).
    .map((m) => {
      const measured = m.logs.filter(isRecording);
      return (measured.length === 1 ? measured[0]! : m.primary).durationMin;
    })
    .sort((a, b) => a - b);
  return lengths[Math.floor((lengths.length - 1) / 2)];
}

/** The latest Freeletics session that is over and not answered yet, or undefined: at most one question at a time. */
export function coachQuestion(
  planned: readonly PlannedSession[],
  logs: readonly LoggedActivity[],
  now: Date,
): CoachQuestion | undefined {
  const since = localDaysBack(now, DAYS_BACK);
  const session = planned
    .filter(
      (s) =>
        s.status === 'accepted' &&
        meansOf(s) === 'coach' &&
        s.start.slice(0, 10) >= since &&
        new Date(s.start).getTime() + s.durationMin * 60_000 <= now.getTime(),
    )
    .sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!session) return undefined;
  const taken = new Set(
    mergedSessions(logs)
      .filter((m) => m.logs.some((l) => l.plannedSessionId))
      .flatMap((m) => m.logs.map((l) => l.id)),
  );
  const asLog = { ...session, source: 'manual', plannedSessionId: undefined };
  const recording = logs
    .filter(
      (l) =>
        isRecording(l) &&
        !l.micro &&
        !taken.has(l.id) &&
        COACH_RECORDING.has(l.activityTypeId) &&
        l.start.slice(0, 10) === session.start.slice(0, 10),
    )
    .sort(
      (a, b) =>
        Number(sameSession(b, asLog)) - Number(sameSession(a, asLog)) ||
        b.durationMin - a.durationMin ||
        a.id.localeCompare(b.id),
    )[0];
  return {
    session,
    minutes: usualMinutes(planned, logs) ?? session.durationMin,
    ...(recording ? { recording } : {}),
  };
}
