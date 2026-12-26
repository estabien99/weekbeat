import { toIsoDate, weekOf } from '../week.ts';
import type { ActivityType, GoalChange, IsoDate, Profile, WeeklyGoal } from './types.ts';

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

/** Whether a session of the activity counts toward the goal. */
export function goalCovers(
  goal: Pick<WeeklyGoal, 'categories' | 'activityTypeIds'>,
  activity: Pick<ActivityType, 'id' | 'category'> | undefined,
): boolean {
  if (!goal.categories?.length && !goal.activityTypeIds?.length) return true;
  if (!activity) return false;
  return !!goal.categories?.includes(activity.category) || !!goal.activityTypeIds?.includes(activity.id);
}

export interface GoalAmounts {
  durationMin: number;
  distanceKm?: number;
}

/** What one session adds to a goal it counts toward: 1, its minutes or its kilometres (none known: nothing). */
export function goalAmount(goal: Pick<WeeklyGoal, 'kind'>, s: GoalAmounts): number {
  return goal.kind === 'sessions' ? 1 : goal.kind === 'minutes' ? s.durationMin : (s.distanceKm ?? 0);
}

/** The sum of kilometres and minutes without the tails of adding decimals (8.1 + 8.2). */
export const roundAmount = (n: number): number => Math.round(n * 100) / 100;

/** Kilometres a person may enter: more than zero, with room for the longest tours. */
export const MAX_DISTANCE_KM = 1000;
export const validDistance = (km: number | undefined): boolean =>
  km === undefined || (Number.isFinite(km) && km > 0 && km <= MAX_DISTANCE_KM);

/** Several goals side by side (#210), as opposed to the one goal for the whole week. */
export const isMix = (goals: readonly WeeklyGoal[]): boolean => goals.some((g) => g.kind === 'distance' || isNamed(g));

/** A goal about certain activities or kinds of sport, not the whole week. */
export const isNamed = (g: WeeklyGoal): boolean => !!g.categories?.length || !!g.activityTypeIds?.length;

/** Sessions several goals ask for, as far as they say: a goal for the whole week includes the others. */
export function sessionsAsked(goals: readonly WeeklyGoal[]): number {
  const count = (gs: readonly WeeklyGoal[]) => gs.reduce((n, g) => n + (g.kind === 'sessions' ? g.target : 1), 0);
  return Math.max(count(goals.filter(isNamed)), count(goals.filter((g) => !isNamed(g))));
}

export const roundKm = (km: number): number => Math.round(km * 10) / 10;

/** Kilometres of a session cut to another length, at the same pace. */
export const kmAt = (s: { distanceKm?: number; durationMin: number }, durationMin: number): { distanceKm?: number } =>
  s.distanceKm === undefined ? {} : { distanceKm: roundKm((s.distanceKm * durationMin) / s.durationMin) };
