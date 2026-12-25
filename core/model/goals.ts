import { toIsoDate, weekOf } from '../week.ts';
import type { GoalChange, IsoDate, Profile, WeeklyGoal } from './types.ts';

/**
 * Goal history (#190): a week keeps the goal it had, so changing the goal never rewrites streaks or points. In the
 * week of the change either goal may count, because nobody should lose a week by setting a new goal in its middle.
 */

const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);

const same = (a: readonly WeeklyGoal[], b: readonly WeeklyGoal[]) => JSON.stringify(a) === JSON.stringify(b);

/** The history after the goals change to `next` on `today`; the goals a week started with are kept once. */
export function goalsChanged(
  profile: Pick<Profile, 'goals' | 'goalHistory'>,
  next: readonly WeeklyGoal[],
  today: IsoDate,
): GoalChange[] | undefined {
  const history = profile.goalHistory;
  const week = mondayOf(today);
  if (same(profile.goals, next) || history?.some((h) => h.week === week)) return history;
  return [...(history ?? []), { week, before: profile.goals }];
}

/** The goals that may count in the week that starts on `weekStart`, the newest first. */
export function goalsOfWeek(profile: Pick<Profile, 'goals' | 'goalHistory'>, weekStart: IsoDate): WeeklyGoal[][] {
  const history = profile.goalHistory ?? [];
  const after = history.find((h) => h.week > weekStart)?.before ?? profile.goals;
  const change = history.find((h) => h.week === weekStart);
  return change ? [after, change.before] : [after];
}
