import type { TFunction } from 'i18next';
import { inPool, type Exercise, type JourneyStepProgress, type SkillTest } from '../core/index.ts';

/** A test result in words: repetitions, or seconds for an exercise that is held. */
export const testAmount = (t: TFunction, exercise: Pick<Exercise, 'hold'>, test: SkillTest) =>
  t(exercise.hold ? 'journey.seconds' : 'journey.reps', { count: test.value });

/** What a journey step asks for now, in one or two sentences. */
export function stepGoal(
  t: TFunction,
  dateText: (iso: string) => string,
  sp: JourneyStepProgress,
  exercise: Pick<Exercise, 'hold' | 'equipment'>,
): string {
  if (sp.state === 'done') return sp.known ? t('journey.known') : t('journey.free');
  if (sp.state === 'next') return t('journey.locked');
  if (sp.step.goal.kind === 'practise') {
    if (inPool(exercise)) {
      const { days } = sp.step.goal;
      return days === 1 ? t('journey.pool.once') : t('journey.pool.practise', { done: sp.days ?? 0, count: days });
    }
    return t('journey.practise', { done: sp.days ?? 0, count: sp.step.goal.days });
  }
  return sp.toBeat
    ? t('journey.beat', { result: testAmount(t, exercise, sp.toBeat), date: dateText(sp.toBeat.on) })
    : t('journey.firstTest');
}

/** What the button for one more practice says: a set, a day in the water, or a distance swum. */
export const addLabel = (t: TFunction, sp: JourneyStepProgress, exercise: Pick<Exercise, 'equipment'>): string =>
  !inPool(exercise)
    ? t('journey.addSet')
    : t(sp.step.goal.kind === 'practise' && sp.step.goal.days === 1 ? 'journey.pool.did' : 'journey.pool.add');

/** What today already has of it. */
export const todayText = (t: TFunction, exercise: Pick<Exercise, 'equipment'>, count: number): string =>
  inPool(exercise) ? t('journey.pool.today') : t('journey.setsToday', { count });
