import type { TFunction } from 'i18next';
import { lastAmount, type Exercise, type PracticeSet } from '../core/index.ts';

/** An amount as a set's `reps` or `seconds`. */
export const amountOf = (exercise: Pick<Exercise, 'hold'>, value: number | undefined) =>
  value === undefined ? {} : exercise.hold ? { seconds: value } : { reps: value };

/** One-tap sets repeat the person's own last number, and the button says so (#177). Without one, just a set. */
export function quickSet(
  t: TFunction,
  sets: readonly PracticeSet[],
  profileId: string,
  exercise: Pick<Exercise, 'id' | 'hold'>,
) {
  const value = lastAmount(sets, profileId, exercise);
  const words = value === undefined ? '' : t(exercise.hold ? 'journey.short.seconds' : 'journey.short.reps', { value });
  return { amount: amountOf(exercise, value), suffix: words && ` · ${words}` };
}
