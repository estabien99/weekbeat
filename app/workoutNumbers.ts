import type { TFunction } from 'i18next';
import i18n from './i18n/index.ts';
import { localeOf } from './format.ts';
import type { Lang, WorkoutSet } from '../core/index.ts';

export const kgText = (kg: number, lang: Lang): string =>
  kg.toLocaleString(localeOf(lang), { useGrouping: false, maximumFractionDigits: 2 });

/** The numbers of one exercise, set by set: "10, 9, 8 Wdh.", or with a weight "10 × 12 kg, 8 × 14 kg". */
export function numbersText(t: TFunction, sets: readonly WorkoutSet[]): string {
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const number = (s: WorkoutSet) => String(s.reps ?? s.seconds);
  const [first] = sets;
  const same = sets.every((s) => s.kg === first?.kg);
  if (!same)
    return sets.map((s) => (s.kg === undefined ? number(s) : `${number(s)} × ${kgText(s.kg, lang)} kg`)).join(', ');
  const text = t(sets.some((s) => s.seconds !== undefined) ? 'workout.numbers.seconds' : 'workout.numbers.reps', {
    list: sets.map(number).join(', '),
  });
  return first?.kg === undefined ? text : `${text} × ${kgText(first.kg, lang)} kg`;
}
