import { useLiveQuery } from 'dexie-react-hooks';
import {
  WORKOUT_TEMPLATES,
  getHousehold,
  recentWorkouts,
  suggestWorkouts,
  toIsoDate,
  weekOf,
  type Exercise,
  type MuscleGroup,
  type PlannedSession,
  type WorkoutSuggestion,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { loadJourneyFocus } from './journeyData.ts';
import { LENGTH_CHOICES } from './workout.ts';

/** The workouts for this session, best fit first; undefined while loading. */
export function useWorkoutSuggestions(
  session: PlannedSession | null | undefined,
  exercises: readonly Exercise[] | undefined,
): WorkoutSuggestion[] | undefined {
  const week = useLiveQuery(async () => {
    if (!session) return undefined;
    const days = weekOf(new Date(`${session.start.slice(0, 10)}T12:00`));
    const sunday = days[6]!;
    const range = [
      [session.profileId, toIsoDate(days[0]!)],
      [session.profileId, toIsoDate(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 1))],
    ] as const;
    const [sessions, logs, focus, household, all] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between(range[0], range[1]).toArray(),
      db.loggedActivities.where('[profileId+start]').between(range[0], range[1]).toArray(),
      loadJourneyFocus(session.profileId, toIsoDate(new Date())),
      getHousehold(db),
      db.plannedSessions
        .where('[profileId+start]')
        .between([session.profileId, ''], [session.profileId, '\uffff'])
        .toArray(),
    ]);
    const others = sessions.filter((s) => s.id !== session.id && ['accepted', 'done'].includes(s.status));
    return {
      others: [...others, ...logs.filter((l) => !l.plannedSessionId && !l.mergedIntoId)],
      focus,
      owned: household?.gear,
      recent: recentWorkouts(all, session.profileId, session.id),
    };
  }, [session?.id, session?.profileId, session?.start]);
  if (!session || !exercises || !week) return undefined;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const worked = new Set<MuscleGroup>(
    week.others.flatMap((s) =>
      'workout' in s && s.workout
        ? s.workout.exerciseIds.flatMap((id) => byId.get(id)?.primary ?? [])
        : ((activityCatalogue.find((a) => a.id === s.activityTypeId)?.muscleGroups ?? []) as MuscleGroup[]),
    ),
  );
  return suggestWorkouts({
    templates: WORKOUT_TEMPLATES,
    exercises,
    rules: knowledgeRules,
    worked,
    littleTime: session.durationMin <= LENGTH_CHOICES[0],
    step: week.focus && byId.get(week.focus.exerciseId),
    owned: week.owned,
    recent: week.recent,
  });
}
