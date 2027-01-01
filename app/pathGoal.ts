import type { TFunction } from 'i18next';
import type { Lang, PathStep } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** What a path's step asks for, in one sentence. */
export function pathGoalText(t: TFunction, lang: Lang, { goal: g }: Pick<PathStep, 'goal'>): string {
  const exerciseName = (id: string) => exerciseLibrary.find((e) => e.id === id)?.name[lang] ?? id;
  if (g.kind === 'block') {
    const block = g.exerciseIds?.length
      ? t('path.goal.blockWith', { exercises: g.exerciseIds.map(exerciseName).join(', ') })
      : t('path.goal.block');
    return g.or ? `${block} ${t('path.goal.orWeeks')} ${pathGoalText(t, lang, { goal: g.or })}` : block;
  }
  if (g.kind === 'skill') {
    return t('path.goal.skill', { exercise: exerciseName(g.exerciseId) });
  }
  const weeks = t('practice.weeksOption', { count: g.weeks });
  // Mid-sentence: English names in lower case, German nouns keep their capital.
  const word = (s: string) => (lang === 'en' ? s.toLowerCase() : s);
  if (g.kind === 'minutes') {
    const kinds = (g.categories ?? []).map((c) => word(t(`activityCategories.${c}`)));
    return kinds.length > 0
      ? t('path.goal.minutesOf', { minutes: g.minutes, weeks, what: kinds.join(t('path.goal.or')) })
      : t('path.goal.minutes', { minutes: g.minutes, weeks });
  }
  const days = t('path.nDays', { count: g.days });
  if (g.kind === 'micro') return t('path.goal.micro', { days, weeks });
  const what = [
    ...(g.categories ?? []).map((c) => word(t(`activityCategories.${c}`))),
    ...(g.activityIds ?? []).map((id) => word(activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id)),
    ...(g.minImpact ? [t('path.goal.impact')] : []),
  ].join(t('path.goal.or'));
  return t('path.goal.days', { what, days, weeks });
}
