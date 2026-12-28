import type { TFunction } from 'i18next';
import type { PlannedSession } from '../core/index.ts';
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
