import type { TFunction } from 'i18next';
import type { Exercise, JourneyStepProgress, SkillTest } from '../core/index.ts';

/** A test result in words: repetitions, or seconds for an exercise that is held. */
export const testAmount = (t: TFunction, exercise: Pick<Exercise, 'hold'>, test: SkillTest) =>
  t(exercise.hold ? 'journey.seconds' : 'journey.reps', { count: test.value });

/** What a journey step asks for now, in one or two sentences. */
export function stepGoal(
  t: TFunction,
  dateText: (iso: string) => string,
  sp: JourneyStepProgress,
  exercise: Pick<Exercise, 'hold'>,
): string {
  if (sp.state === 'done') return sp.known ? t('journey.known') : t('journey.free');
  if (sp.state === 'next') return t('journey.locked');
  if (sp.step.goal.kind === 'practise') {
    return t('journey.practise', { done: sp.days ?? 0, count: sp.step.goal.days });
  }
  return sp.toBeat
    ? t('journey.beat', { result: testAmount(t, exercise, sp.toBeat), date: dateText(sp.toBeat.on) })
    : t('journey.firstTest');
}
