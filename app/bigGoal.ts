import type { ActivityType, BigGoal, Lang } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { hasDistance, kmText } from './distance.ts';

/** The page of the big goal (#230). */
export const BIG_GOAL_HASH = '#/ziel';

/** Weekbeat plans hikes toward them, though it never proposes the tours themselves. */
const TOURS = new Set(['day-hike', 'trekking']);
/** Rides are one choice, whatever their pace. */
const SAME = new Set(['cycling-easy']);

/** What a big goal can be about: sports with kilometres that Weekbeat can plan, in the real world. */
export const goalActivities = (): ActivityType[] =>
  activityCatalogue.filter(
    (a) =>
      hasDistance(a.id) &&
      !SAME.has(a.id) &&
      (a.suggest !== 'never' || TOURS.has(a.id)) &&
      (a.setting !== 'indoor' || a.category === 'swimming'),
  );

/** What the person calls it, else "100 km Radfahren". */
export const goalName = (goal: BigGoal, lang: Lang): string =>
  goal.name ??
  `${kmText(goal.distanceKm, lang)} km ${activityCatalogue.find((a) => a.id === goal.activityTypeId)?.name[lang] ?? ''}`.trim();
