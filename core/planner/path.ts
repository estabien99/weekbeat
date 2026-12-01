import { matchesSuggestion } from '../knowledge.ts';
import type { ActivityType } from '../model/types.ts';
import { dayIndexOf } from './time.ts';
import type { PathFocus, PlanInput } from './types.ts';
import type { ProfileWeek } from './week.ts';

/**
 * Paths (#107, A): the current step of a person's active path is a soft preference. The planner only sees the step
 * as plain data (`PlanInput.pathFocus`); the app derives it from the enrollment.
 */

export function focusOf(week: ProfileWeek, input: Pick<PlanInput, 'pathFocus'>): PathFocus | undefined {
  return input.pathFocus?.find((f) => f.profileId === week.profile.id);
}

export function matchesFocus(focus: PathFocus, activity: ActivityType | undefined): boolean {
  return (
    !!activity &&
    (matchesSuggestion(activity, { categories: focus.categories, minImpact: focus.minImpact }) ||
      !!focus.activityIds?.includes(activity.id))
  );
}

/** Days of this week with a session that matches the step. */
export function focusDays(week: ProfileWeek, focus: PathFocus): number {
  return new Set(week.done.filter((d) => matchesFocus(focus, d.activity)).map((d) => dayIndexOf(d.start))).size;
}

/** The candidate adds a new matching day: it matches and its day has no matching session yet. */
export function addsFocusDay(week: ProfileWeek, focus: PathFocus, activity: ActivityType, start: number): boolean {
  const day = dayIndexOf(start);
  return (
    matchesFocus(focus, activity) &&
    !week.done.some((d) => dayIndexOf(d.start) === day && matchesFocus(focus, d.activity))
  );
}

/** The step, while this week still has fewer matching days than it asks for; else undefined. */
export function openFocus(week: ProfileWeek, input: Pick<PlanInput, 'pathFocus'>): PathFocus | undefined {
  const focus = focusOf(week, input);
  return focus && focusDays(week, focus) < focus.days ? focus : undefined;
}
