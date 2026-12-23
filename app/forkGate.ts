import { PATHS, forkRhythm, type ForkRhythm, type Journey, type Profile } from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import type { PathWorld } from './practiceData.ts';

/** How the rhythm of a journey's fork stands for a person; undefined without a fork. */
export const rhythmOf = (journey: Journey, profile: Profile, world: PathWorld, today: string): ForkRhythm | undefined =>
  forkRhythm({
    journey,
    paths: PATHS,
    profile,
    enrollments: world.enrollments,
    logs: world.logs,
    planned: world.planned,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today,
  });
