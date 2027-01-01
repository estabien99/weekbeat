import {
  type ActivityType,
  type KnowledgeRule,
  type IsoDate,
  type LoggedActivity,
  type PathEnrollment,
  type PathFocus,
  type PlannedSession,
  type PracticeBlock,
  type Profile,
  activeEnrollment,
  pathById,
  pathProgress,
  weeklyGoalOf,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';

export interface PathFocusInput {
  profiles: readonly Profile[];
  enrollments: readonly PathEnrollment[];
  logs: readonly LoggedActivity[];
  planned: readonly PlannedSession[];
  blocks: readonly PracticeBlock[];
  catalogue: readonly ActivityType[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
}

/**
 * The planner's path preference (#107): per person with an active enrollment, the current step when it asks for
 * days of activity, also as the other way to meet a block. Finished paths add nothing.
 */
export function pathFocusFor(input: PathFocusInput): PathFocus[] {
  return input.profiles.flatMap((profile) => {
    // A plan goes first while it runs (#351), then the long path; micro sessions never take a slot
    // (#107).
    for (const kind of ['plan', 'long'] as const) {
      const focus = focusFor(input, profile, kind);
      if (focus) return [focus];
    }
    return [];
  });
}

function focusFor(input: PathFocusInput, profile: Profile, kind: 'plan' | 'long'): PathFocus | undefined {
  const enrollment = activeEnrollment(input.enrollments, profile.id, (id) => pathById(id)?.kind, kind);
  const path = enrollment && pathById(enrollment.pathId);
  if (!enrollment || !path) return undefined;
  const progress = pathProgress({
    enrollment,
    path,
    profile,
    logs: input.logs,
    planned: input.planned,
    catalogue: input.catalogue,
    blocks: input.blocks,
    rules: input.rules,
    today: input.today,
    exercises: exerciseLibrary,
  });
  const current = progress.current;
  const step = current === undefined ? undefined : path.steps[current];
  const weekly = step && weeklyGoalOf(step.goal);
  if (current === undefined || weekly?.kind !== 'days') return undefined;
  const { categories, minImpact, activityIds, days } = weekly;
  return {
    profileId: profile.id,
    pathName: path.name,
    step: current + 1,
    steps: path.steps.length,
    ...(categories ? { categories } : {}),
    ...(minImpact ? { minImpact } : {}),
    ...(activityIds ? { activityIds } : {}),
    days,
  };
}
