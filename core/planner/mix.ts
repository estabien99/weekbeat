import { goalAmount, goalCovers, roundKm, sessionsAsked } from '../model/goals.ts';
import { distanceOf } from '../model/merge.ts';
import type { ActivityType, I18nText, Id, LoggedActivity, WeeklyGoal } from '../model/types.ts';
import { SHORT_VARIANT_MIN } from './skips.ts';

/** Several goals side by side (#210): what a session adds to them, and how long and far it should be. */

export interface Round {
  distanceKm: number;
  durationMin: number;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/**
 * The person's usual round of an activity: the median of their logged kilometres, at the median of their own pace. Until
 * a log has kilometres, what they entered with the goal. Undefined without either: no pace is made up.
 */
export function usualRound(
  profileId: Id,
  activityId: Id,
  goal: Pick<WeeklyGoal, 'usual'>,
  logs: readonly LoggedActivity[],
): Round | undefined {
  const rounds = logs
    .filter((l) => l.profileId === profileId && l.activityTypeId === activityId && !l.mergedIntoId && !l.micro)
    .flatMap((l) => {
      const km = distanceOf(logs.filter((o) => o.id === l.id || o.mergedIntoId === l.id));
      return km && l.durationMin > 0 ? [{ km, pace: l.durationMin / km }] : [];
    });
  if (rounds.length === 0) return goal.usual;
  const km = median(rounds.map((r) => r.km));
  return { distanceKm: km, durationMin: km * median(rounds.map((r) => r.pace)) };
}

/** Slightly more than the usual round is still that round, so 50 km are two rounds of 24, not three. */
const ROUND_SLACK = 0.1;
/** What is left at the end is never less than half a round: nobody sets off for two kilometres. */
const LEAST_ROUND = 0.5;

/** The next round toward the open kilometres: they are shared evenly over as few usual rounds as they need. */
export function nextRound(openKm: number, usual: Round, longestMin: number): Round {
  const rounds = Math.max(1, Math.ceil(openKm / usual.distanceKm - ROUND_SLACK));
  const km = Math.max(openKm / rounds, usual.distanceKm * LEAST_ROUND);
  const pace = usual.durationMin / usual.distanceKm;
  const durationMin = Math.max(1, Math.min(longestMin, Math.ceil((km * pace) / 5) * 5));
  return { distanceKm: Math.min(Math.ceil(km * 10 - 1e-6) / 10, roundKm(durationMin / pace)), durationMin };
}

/** Whether the session brings the goal forward; a ride without kilometres does nothing for a kilometre goal. */
export const serves = (
  goal: WeeklyGoal,
  s: { activity?: ActivityType; durationMin: number; distanceKm?: number },
): boolean => goalCovers(goal, s.activity) && goalAmount(goal, s) > 0;

/** Length with several goals when neither the person nor their logs set one: the weekly minutes shared by the sessions. */
export const mixLength = (goals: readonly WeeklyGoal[], weeklyMinutes: number): number =>
  Math.max(SHORT_VARIANT_MIN, Math.round(weeklyMinutes / Math.max(1, sessionsAsked(goals))));

/** "Radfahren", "Wandern und Joggen": what a goal is about; undefined for the whole week. */
export function goalName(
  goal: Pick<WeeklyGoal, 'categories' | 'activityTypeIds'>,
  catalogue: readonly ActivityType[],
  categories: Readonly<Record<string, I18nText>>,
): I18nText | undefined {
  const names = [
    ...(goal.categories ?? []).flatMap((c) => categories[c] ?? []),
    ...(goal.activityTypeIds ?? []).flatMap((id) => catalogue.find((a) => a.id === id)?.name ?? []),
  ];
  if (names.length === 0) return undefined;
  const en = names.map((n) => n.en).join(', ');
  return { de: names.map((n) => n.de).join(', '), en: en.charAt(0).toUpperCase() + en.slice(1) };
}
