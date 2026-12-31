import type { Id, IntervalsData, KnowledgeRule, WorkoutTemplate } from '../model/types.ts';

/** The sourced times of a timed workout; undefined for every other workout, or without the rule. */
export function intervalsOf(template: WorkoutTemplate, rules: readonly KnowledgeRule[]): IntervalsData | undefined {
  const rule = rules.find((r) => r.id === template.timed?.ruleId);
  return rule?.part === 'intervals' ? rule.data : undefined;
}

export interface IntervalPhase {
  kind: 'warmUp' | 'hard' | 'easy' | 'coolDown';
  seconds: number;
  /** The exercise of a hard bout; for an easy one the exercise that comes next. */
  exerciseId?: Id;
  /** How many of it, when the minute has a number (#349). */
  reps?: number;
}

/** The timed workout from start to end. With fewer exercises than bouts they start over. */
export function intervalPhases(d: IntervalsData, exerciseIds: readonly Id[]): IntervalPhase[] {
  if (exerciseIds.length === 0) return [];
  const bouts = Array.from({ length: d.bouts }, (_, i) => exerciseIds[i % exerciseIds.length]!);
  return [
    { kind: 'warmUp', seconds: d.warmUpSec },
    ...bouts.flatMap((exerciseId, i): IntervalPhase[] => [
      ...(i > 0 ? [{ kind: 'easy', seconds: d.easySec, exerciseId } as const] : []),
      { kind: 'hard', seconds: d.hardSec, exerciseId },
    ]),
    { kind: 'coolDown', seconds: d.coolDownSec },
  ];
}

/** A new exercise every minute (#349), as many whole rounds as fit, at least one. */
export function minutePhases(exerciseIds: readonly Id[], reps: readonly number[], minutes: number): IntervalPhase[] {
  if (exerciseIds.length === 0) return [];
  const rounds = Math.max(1, Math.floor(minutes / exerciseIds.length));
  return Array.from({ length: rounds }, () =>
    exerciseIds.map((exerciseId, i): IntervalPhase => ({ kind: 'hard', seconds: 60, exerciseId, reps: reps[i] ?? 1 })),
  ).flat();
}

/** Whole minutes from the warm-up to the end. */
export const intervalMinutes = (d: IntervalsData): number =>
  Math.ceil((d.warmUpSec + d.bouts * d.hardSec + (d.bouts - 1) * d.easySec + d.coolDownSec) / 60);

/** Where in the workout the given second is; undefined once it is over. */
export function phaseAt(
  phases: readonly IntervalPhase[],
  elapsedSec: number,
): { index: number; leftSec: number } | undefined {
  let end = 0;
  for (const [index, p] of phases.entries()) {
    end += p.seconds;
    if (elapsedSec < end) return { index, leftSec: end - elapsedSec };
  }
  return undefined;
}
