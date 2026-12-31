import { useLiveQuery } from 'dexie-react-hooks';
import {
  WORKOUT_TEMPLATES,
  buildWorkout,
  getHousehold,
  recentWorkouts,
  seedOf,
  startWorkoutWith,
  suggestWorkouts,
  toIsoDate,
  weekOf,
  type BuiltWorkout,
  type Exercise,
  type Id,
  type MuscleGroup,
  type PlannedSession,
  type WorkoutSuggestion,
  type WorkoutTemplate,
} from '../core/index.ts';
import { AGAINST_CLOCK } from '../connectors/freeletics-coach/coach.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { loadJourneyFocus } from './journeyData.ts';
import { LENGTH_CHOICES } from './workout.ts';

export interface WorkoutOffers {
  /** The workouts for this session, best fit first. */
  suggestions: WorkoutSuggestion[];
  /** The workout with other exercises (#349); a new `turn` gives a new mix. */
  mix: (template: WorkoutTemplate, now: readonly Id[], turn: number) => BuiltWorkout;
}

/** What this session can be done with; undefined while loading. */
export function useWorkoutSuggestions(
  session: PlannedSession | null | undefined,
  exercises: readonly Exercise[] | undefined,
): WorkoutOffers | undefined {
  const week = useLiveQuery(async () => {
    if (!session) return undefined;
    const days = weekOf(new Date(`${session.start.slice(0, 10)}T12:00`));
    const sunday = days[6]!;
    const range = [
      [session.profileId, toIsoDate(days[0]!)],
      [session.profileId, toIsoDate(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 1))],
    ] as const;
    const [sessions, logs, focus, household, all, profile] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between(range[0], range[1]).toArray(),
      db.loggedActivities.where('[profileId+start]').between(range[0], range[1]).toArray(),
      loadJourneyFocus(session.profileId, toIsoDate(new Date())),
      getHousehold(db),
      db.plannedSessions
        .where('[profileId+start]')
        .between([session.profileId, ''], [session.profileId, '\uffff'])
        .toArray(),
      db.profiles.get(session.profileId),
    ]);
    const others = sessions.filter((s) => s.id !== session.id && ['accepted', 'done'].includes(s.status));
    return {
      others: [...others, ...logs.filter((l) => !l.plannedSessionId && !l.mergedIntoId)],
      focus,
      owned: household?.gear,
      level: profile?.level,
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
  const step = week.focus && byId.get(week.focus.exerciseId);
  const { owned, recent, level } = week;
  return {
    suggestions: suggestWorkouts({
      templates: WORKOUT_TEMPLATES,
      exercises,
      rules: knowledgeRules,
      worked,
      littleTime: session.durationMin <= LENGTH_CHOICES[0],
      step,
      owned,
      recent,
      level,
      hardKind: AGAINST_CLOCK.has(session.activityTypeId) ? session.activityTypeId : undefined,
    }),
    mix: (template, now, turn) => {
      const mixed = buildWorkout(template, exercises, knowledgeRules, [now, ...recent], {
        seed: seedOf(`${session.id} ${now.join()} ${turn}`),
        level,
      });
      // The open step of the journey stays in front, as in the suggestion.
      return step && now[0] === step.id
        ? startWorkoutWith(mixed, template, step, exercises, knowledgeRules, owned)
        : mixed;
    },
  };
}
