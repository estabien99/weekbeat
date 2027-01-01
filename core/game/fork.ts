import { pathProgress, type PathInput } from '../paths/progress.ts';
import type { Journey, Path, PathEnrollment, PathStep } from '../model/types.ts';

/** How the weekly rhythm of a journey's fork stands. */
export interface ForkRhythm {
  path: Path;
  step: PathStep;
  /** The person walks this path now. */
  walking: boolean;
  weeksMet: number;
  weeks: number;
  met: boolean;
}

/**
 * The rhythm half of a fork (owner decision 23.12.2026: a skill and a weekly rhythm together open it). It counts from
 * the day the person took the path, whatever step of the path they are on, and also on a path they have left: weeks
 * once kept stay kept. Their own weeks only, also on a path walked together.
 */
export function forkRhythm(
  input: Omit<PathInput, 'enrollment' | 'path' | 'partners' | 'blocks'> & {
    journey: Journey;
    paths: readonly Path[];
    enrollments: readonly PathEnrollment[];
  },
): ForkRhythm | undefined {
  const { journey, paths, enrollments, ...rest } = input;
  const path = paths.find((p) => p.id === journey.fork?.rhythm.pathId);
  const step = path?.steps.find((s) => s.id === journey.fork?.rhythm.stepId);
  if (!path || !step || !('weeks' in step.goal)) return undefined;
  // Another path with the very same step keeps its weeks too, such as the one for mountain bikers (#398).
  const same = (p: Path) =>
    p.steps.some((s) => s.id === step.id && JSON.stringify(s.goal) === JSON.stringify(step.goal));
  const holds = new Map(paths.filter(same).map((p) => [p.id, p]));
  const own = enrollments.filter((e) => e.profileId === input.profile.id && holds.has(e.pathId));
  const walked = own.find((e) => !e.endedOn);
  const kept = own.map(
    (enrollment) =>
      pathProgress({ ...rest, enrollment, path: { ...path, steps: [step] }, blocks: [] }).steps[0]?.weeksMet ?? 0,
  );
  const weeksMet = Math.max(0, ...kept);
  return {
    path: (walked && holds.get(walked.pathId)) ?? path,
    step,
    walking: !!walked,
    weeksMet,
    weeks: step.goal.weeks,
    met: weeksMet >= step.goal.weeks,
  };
}
