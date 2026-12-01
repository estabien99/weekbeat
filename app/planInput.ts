import { allExercises, type IsoDate, type IsoDateTime, type PlanInput } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { withProviderLimits } from './memberships.ts';
import { pathFocusFor } from './pathFocus.ts';

/** Everything the planner reads, straight from this device's database (nothing leaves the device). */
export async function loadPlanInput(weekStart: IsoDate, notBefore: IsoDateTime): Promise<PlanInput> {
  const [profiles, availability, places, memberships, programmes, anchors, logs, custom, enrollments, blocks] =
    await Promise.all([
      db.profiles.toArray(),
      db.availability.toArray(),
      db.places.toArray(),
      db.memberships.toArray(),
      db.programmes.toArray(),
      db.plannedSessions.toArray(),
      db.loggedActivities.toArray(),
      db.customExercises.toArray(),
      db.pathEnrollments.toArray(),
      db.practiceBlocks.toArray(),
    ]);
  return {
    weekStart,
    notBefore,
    profiles,
    availability,
    places,
    memberships: withProviderLimits(memberships),
    programmes,
    anchors,
    logs,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    // Built-in workouts use the library plus the household's own and imported exercises.
    exercises: allExercises(exerciseLibrary, custom),
    // The current step of each person's active path is a soft preference (#107).
    pathFocus: pathFocusFor({
      profiles,
      enrollments,
      logs,
      planned: anchors,
      blocks,
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today: notBefore.slice(0, 10),
    }),
  };
}
