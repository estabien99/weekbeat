import type { TFunction } from 'i18next';
import {
  mergedSessions,
  sessionOfPlanned,
  type IsoDate,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
  type TrackNote,
} from '../core/index.ts';
import { sessionsGoalOf } from './goalLine.ts';
import { restingCheck } from './resting.ts';

/** A week in numbers (#288), the same on every page: what is done, what is still to come and the goal. */
export interface WeekSum {
  done: number;
  planned: number;
  /** Only a goal that counts sessions, less in a quieter week, and none once the week is over: nobody gets a bill. */
  goal?: number;
}

const plusDays = (iso: IsoDate, n: number): IsoDate =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** What of a planned session did not happen is left out, and so is what rests in a pause. Breaks are no sessions. */
export function weekSum(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  logs: readonly LoggedActivity[],
  planned: readonly PlannedSession[],
): WeekSum {
  const end = plusDays(weekStart, 7);
  const inWeek = (start: string) => start >= weekStart && start < end;
  const own = planned.filter((s) => s.profileId === profile.id);
  const rests = restingCheck(profile, today);
  // Merged before filtering by week, so a log merged into another one never counts twice.
  const merged = mergedSessions(
    logs.filter((l) => l.profileId === profile.id),
    own,
  );
  const goal = end > today ? sessionsGoalOf(profile, weekStart) : undefined;
  return {
    done: merged.filter((m) => inWeek(m.primary.start)).length,
    planned: own.filter(
      (s) =>
        s.status === 'accepted' &&
        inWeek(s.start) &&
        s.start.slice(0, 10) >= today &&
        !rests(s) &&
        !sessionOfPlanned(merged, s.id),
    ).length,
    ...(goal !== undefined ? { goal } : {}),
  };
}

/** Never says "0 done". Empty when there is nothing to say. */
export const weekSumText = (t: TFunction, { done, planned, goal }: WeekSum): string =>
  [
    ...(done > 0 ? [t('week.sum.done', { count: done })] : []),
    ...(planned > 0 ? [t('week.sum.planned', { count: planned })] : []),
    ...(goal !== undefined ? [t('week.sum.goal', { count: goal })] : []),
  ].join(' · ');

/** What the week strip shows: everything done, and what is still to come. */
export const stripNotes = <N extends Pick<TrackNote, 'day' | 'done'>>(
  { weekStart, notes }: { weekStart: IsoDate; notes: readonly N[] },
  today: IsoDate,
): N[] => notes.filter((n) => n.done || plusDays(weekStart, n.day) >= today);

export const stripDays = (weekStart: IsoDate): IsoDate[] => Array.from({ length: 7 }, (_, i) => plusDays(weekStart, i));
