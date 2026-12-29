import type { TFunction } from 'i18next';
import {
  latelyFor,
  toIsoDate,
  wayTo,
  weekOf,
  weeksTo,
  type ActivityType,
  type BigGoal,
  type Id,
  type IsoDate,
  type Lang,
  type LoggedActivity,
  type PlannedSession,
  type WayWeek,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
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

/** The weeks up to the goal, worked out anew from what really happened; once this week's long one is done, from the next. */
export function wayFrom(
  goal: BigGoal,
  profileId: Id,
  logs: readonly LoggedActivity[],
  sessions: readonly PlannedSession[],
  today: IsoDate,
): WayWeek[] {
  const at = new Date(`${today}T12:00`);
  const [thisWeek, nextWeek] = [0, 7].map((n) =>
    toIsoDate(weekOf(new Date(at.getFullYear(), at.getMonth(), at.getDate() + n))[0]!),
  ) as [IsoDate, IsoDate];
  const done = sessions.some((s) => s.effort === 'long' && s.status === 'done' && s.start >= thisWeek);
  const monday = done && goal.date >= nextWeek ? nextWeek : thisWeek;
  return wayTo(goal, latelyFor(goal, profileId, { logs, sessions }, monday, knowledgeRules).km, monday, knowledgeRules);
}

/** How long it still is, in a few words. */
export function goalWhen(t: TFunction, goal: BigGoal, today: IsoDate): string {
  if (goal.date < today) return t('bigGoal.line.over');
  if (goal.date === today) return t('bigGoal.line.today');
  const weeks = weeksTo(goal, today);
  return weeks === 0 ? t('bigGoal.line.thisWeek') : t('bigGoal.line.weeks', { count: weeks });
}
