import type { TFunction } from 'i18next';
import type { WorkoutSet } from '../core/index.ts';

/** The numbers of one exercise, set by set: "10, 9, 8 Wdh." */
export const numbersText = (t: TFunction, sets: readonly WorkoutSet[]): string =>
  t(sets.some((s) => s.seconds !== undefined) ? 'workout.numbers.seconds' : 'workout.numbers.reps', {
    list: sets.map((s) => s.reps ?? s.seconds).join(', '),
  });
