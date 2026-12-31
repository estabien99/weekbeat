import {
  allExercises,
  getHousehold,
  putOffBy,
  toIsoDate,
  type IsoDate,
  type IsoDateTime,
  type PlanInput,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { loadDaylight } from './daylight.ts';
import { withProviderLimits } from './memberships.ts';
import { goalFocus } from './goalFocus.ts';
import { loadJourneyFocus } from './journeyData.ts';
import { pathFocusFor } from './pathFocus.ts';
import { storedWeather } from './weather.ts';

/** Everything the planner reads, straight from this device's database (nothing leaves the device). */
export async function loadPlanInput(weekStart: IsoDate, notBefore: IsoDateTime): Promise<PlanInput> {
  const [y = 1970, m = 1, d = 1] = weekStart.split('-').map(Number);
  const weekEnd = toIsoDate(new Date(y, m - 1, d + 6));
  const [
    profiles,
    availability,
    places,
    memberships,
    programmes,
    anchors,
    logs,
    custom,
    enrollments,
    blocks,
    weather,
    daylight,
    household,
    sets,
  ] = await Promise.all([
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
    // The stored forecast for this week's days (weather connector, when the person turned it on).
    storedWeather(weekStart, weekEnd),
    loadDaylight(weekStart),
    getHousehold(db),
    db.workoutSets.toArray(),
  ]);
  const today = notBefore.slice(0, 10);
  const focus = await Promise.all(profiles.map((p) => loadJourneyFocus(p.id, today)));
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
    daylight,
    weather: weather.map(({ date, condition }) => ({ date, condition })),
    // Built-in workouts use the library plus the household's own and imported exercises.
    exercises: allExercises(exerciseLibrary, custom),
    goalFocus: profiles.map((p) => ({ profileId: p.id, muscles: goalFocus(p) })),
    putOff: profiles.map((p) => ({ profileId: p.id, exerciseIds: putOffBy(p.id, anchors, sets) })),
    ...(household?.gear ? { gear: household.gear } : {}),
    // The current step of each person's active path is a soft preference (#107).
    pathFocus: pathFocusFor({
      profiles,
      enrollments,
      logs,
      planned: anchors,
      blocks,
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today,
    }),
    // The open step of each person's journey (#177).
    journeyFocus: focus.filter((f) => f !== undefined),
  };
}
