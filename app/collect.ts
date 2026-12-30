import type { TFunction } from 'i18next';
import {
  goalCovers,
  inPool,
  leadsTo,
  practiceUsable,
  trainingFor,
  type ActivityType,
  type CollectGoal,
  type CollectInput,
  type Exercise,
  type Lang,
  type LoggedActivity,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
  type TotalGoal,
  type YearGoal,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { ACTIVITY, CATEGORY, mayCountKm } from './band.ts';
import { hasDistance } from './distance.ts';
import { localeOf } from './format.ts';

/** The page of the goals that add up (#230), and the same with one kind already chosen. */
export const COLLECT_HASH = '#/sammeln';
export const YEAR_HASH = `${COLLECT_HASH}/jahr`;
export const NUMBER_HASH = `${COLLECT_HASH}/zahl`;

/** What a goal can be about: rides and hikes are one choice each, whatever their pace or length. */
export const yearActivities = (unit: YearGoal['unit']): ActivityType[] =>
  activityCatalogue.filter(
    (a) => trainingFor({ activityTypeId: a.id }) === a.id && (unit !== 'km' || hasDistance(a.id)),
  );

/** Whether kilometres, days or sessions of `about` ("", a kind or an activity) can be counted. */
export const yearFits = (unit: YearGoal['unit'], about: string): boolean => unit !== 'km' || mayCountKm(about);

/** The choice of the form as a goal's filter; an activity brings its longer and easier forms along. */
export const yearFilter = (about: string): Pick<YearGoal, 'categories' | 'activityTypeIds'> => {
  if (about.startsWith(CATEGORY)) return { categories: [about.slice(CATEGORY.length)] };
  if (!about.startsWith(ACTIVITY)) return {};
  const activityTypeId = about.slice(ACTIVITY.length);
  const others = activityCatalogue.filter((a) => a.id !== activityTypeId && leadsTo({ activityTypeId }, a.id));
  return { activityTypeIds: [activityTypeId, ...others.map((a) => a.id)] };
};

/** Whether an activity adds something to a year goal. */
export const addsTo = (goal: YearGoal | TotalGoal, a: ActivityType): boolean =>
  goalCovers(goal, a) && (goal.unit !== 'km' || hasDistance(a.id));

/** Exercises for a number: repetitions with a sourced dose, no variants (they count along) and nothing for the pool. */
export const numberExercises = (): Exercise[] =>
  exerciseLibrary.filter((e) => !e.variantOf && !inPool(e) && practiceUsable(e, knowledgeRules));

export const collectInput = (
  profile: Profile,
  today: string,
  data: { logs: readonly LoggedActivity[]; sets: readonly PracticeSet[]; blocks: readonly PracticeBlock[] },
): CollectInput => ({
  profile,
  today,
  logs: data.logs,
  sets: data.sets,
  blocks: data.blocks,
  catalogue: activityCatalogue,
  exercises: exerciseLibrary,
  rules: knowledgeRules,
});

/** A whole amount as people type it, "1500", "1.500" or "1,500"; NaN for anything else. */
export const typedAmount = (s: string): number => {
  const text = s.trim();
  if (/^\d+$/.test(text)) return Number(text);
  return /^\d{1,3}([.,\s]\d{3})+$/.test(text) ? Number(text.replace(/\D/g, '')) : Number.NaN;
};

/** "1.500" / "1,500". */
export const amountText = (n: number, lang: Lang): string => new Intl.NumberFormat(localeOf(lang)).format(n);

/** "1.500 km Radfahren", "100 aktive Tage", "1.000 × Liegestütz". */
export function collectName(t: TFunction, lang: Lang, goal: CollectGoal): string {
  const count = goal.target;
  const target = amountText(count, lang);
  if (goal.kind === 'number') {
    const name = exerciseLibrary.find((e) => e.id === goal.exerciseId)?.name[lang] ?? goal.exerciseId;
    return t('collect.name.number', { target, name });
  }
  const [activity, category] = [goal.activityTypeIds?.[0], goal.categories?.[0]];
  const name =
    activity !== undefined
      ? (activityCatalogue.find((a) => a.id === activity)?.name[lang] ?? activity)
      : category !== undefined
        ? t(`activityCategories.${category}`, { defaultValue: category })
        : undefined;
  if (name === undefined) {
    return goal.unit === 'km'
      ? t('collect.name.km', { target })
      : t(goal.unit === 'days' ? 'collect.name.days' : 'collect.name.sessionsAll', { count, target });
  }
  return goal.unit === 'days'
    ? t('collect.name.daysAbout', { count, target, name })
    : t('collect.name.about', { amount: t(`collect.name.${goal.unit}`, { target }), name });
}

/** "340 von 1.500 km". */
export const collectSo = (t: TFunction, lang: Lang, goal: CollectGoal, done: number): string =>
  t(`collect.so.${goal.kind === 'number' ? 'number' : goal.unit}`, {
    done: amountText(done, lang),
    target: amountText(goal.target, lang),
  });
