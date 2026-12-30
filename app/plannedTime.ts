import type { TFunction } from 'i18next';
import { correctable, type MergedSession, type PlannedSession, sessionOfPlanned } from '../core/index.ts';
import { partOf } from './setupPlan.ts';

/**
 * Whether anybody set the clock time: a class with a booking, a date with a friend, a session together, an own or edited one. The planner
 * only picks the first free minute of a window, which is no appointment (#220). It writes the start it picked into the
 * id, so a session somebody moved to another time is told apart.
 */
export function hasSetTime(s: Pick<PlannedSession, 'id' | 'start' | 'booking' | 'withProfileIds' | 'meet'>): boolean {
  // A friend was told the time, with or without an answer yet.
  if (s.booking || s.meet || (s.withProfileIds?.length ?? 0) > 0) return true;
  return !/^(plan|replan|fallback):/.test(s.id) || !s.id.includes(s.start.slice(0, 16));
}

/** "18:30" when somebody set the time, else "abends". */
export function timeText(s: Parameters<typeof hasSetTime>[0], t: TFunction): string {
  const time = s.start.slice(11, 16);
  return hasSetTime(s) ? time : t(`setup.times.parts.${partOf(time)}`);
}

/**
 * A done session as it really happened: day, time, length and activity of the log made in Weekbeat, so that a
 * correction shows (#314). The saved plan stays. A device recording changes nothing here.
 */
export function asDone(s: PlannedSession, logged: readonly MergedSession[]): PlannedSession {
  if (s.status !== 'done') return s;
  const log = sessionOfPlanned(logged, s.id)?.logs.find((l) => correctable(l) && l.plannedSessionId === s.id);
  if (!log) return s;
  const real = { ...s, start: log.start, durationMin: log.durationMin };
  if (log.activityTypeId === s.activityTypeId) return real;
  // Another activity: what named the planned one no longer fits.
  return {
    ...real,
    activityTypeId: log.activityTypeId,
    distanceKm: undefined,
    effort: undefined,
    workout: undefined,
    planDay: undefined,
    programmeId: undefined,
    coachId: undefined,
    booking: undefined,
  };
}
