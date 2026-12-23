import type { TFunction } from 'i18next';
import type { Lang, PathStep } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** What a path's step asks for, in one sentence. */
export function pathGoalText(t: TFunction, lang: Lang, { goal: g }: PathStep): string {
  const exerciseName = (id: string) => exerciseLibrary.find((e) => e.id === id)?.name[lang] ?? id;
  if (g.kind === 'block') {
    if (!g.exerciseIds?.length) return t('path.goal.block');
    return t('path.goal.blockWith', { exercises: g.exerciseIds.map(exerciseName).join(', ') });
  }
  if (g.kind === 'skill') {
    return t('path.goal.skill', { exercise: exerciseName(g.exerciseId) });
  }
  const weeks = t('practice.weeksOption', { count: g.weeks });
  if (g.kind === 'minutes') return t('path.goal.minutes', { minutes: g.minutes, weeks });
  const days = t('path.nDays', { count: g.days });
  if (g.kind === 'micro') return t('path.goal.micro', { days, weeks });
  // Mid-sentence: English names in lower case, German nouns keep their capital.
  const word = (s: string) => (lang === 'en' ? s.toLowerCase() : s);
  const what = [
    ...(g.categories ?? []).map((c) => word(t(`activityCategories.${c}`))),
    ...(g.activityIds ?? []).map((id) => word(activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id)),
    ...(g.minImpact ? [t('path.goal.impact')] : []),
  ].join(t('path.goal.or'));
  return t('path.goal.days', { what, days, weeks });
}
