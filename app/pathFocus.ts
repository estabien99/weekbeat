import {
  type ActivityType,
  type IsoDate,
  type LoggedActivity,
  type PathEnrollment,
  type PathFocus,
  type PlannedSession,
  type PracticeBlock,
  type Profile,
  pathById,
  pathProgress,
} from '../core/index.ts';

export interface PathFocusInput {
  profiles: readonly Profile[];
  enrollments: readonly PathEnrollment[];
  logs: readonly LoggedActivity[];
  planned: readonly PlannedSession[];
  blocks: readonly PracticeBlock[];
  catalogue: readonly ActivityType[];
  today: IsoDate;
}

/**
 * The planner's path preference (#107): per person with an active enrollment, the current step when it asks for
 * days of activity. Block steps and finished paths add nothing.
 */
export function pathFocusFor(input: PathFocusInput): PathFocus[] {
  return input.profiles.flatMap((profile) => {
    const enrollment = input.enrollments.find((e) => e.profileId === profile.id && !e.endedOn);
    const path = enrollment && pathById(enrollment.pathId);
    if (!enrollment || !path) return [];
    const progress = pathProgress({
      enrollment,
      path,
      profile,
      logs: input.logs,
      planned: input.planned,
      catalogue: input.catalogue,
      blocks: input.blocks,
      today: input.today,
    });
    const current = progress.current;
    const step = current === undefined ? undefined : path.steps[current];
    if (current === undefined || !step || step.goal.kind !== 'days') return [];
    const { categories, minImpact, days } = step.goal;
    return [
      {
        profileId: profile.id,
        pathName: path.name,
        step: current + 1,
        steps: path.steps.length,
        ...(categories ? { categories } : {}),
        ...(minImpact ? { minImpact } : {}),
        days,
      },
    ];
  });
}
