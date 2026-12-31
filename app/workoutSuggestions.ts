import { useLiveQuery } from 'dexie-react-hooks';
import {
  HOME_GEAR,
  WORKOUT_TEMPLATES,
  buildWorkout,
  getHousehold,
  isStretching,
  putOffBy,
  recentWorkouts,
  seedOf,
  startWorkoutWith,
  suggestWorkouts,
  toIsoDate,
  weekOf,
  type BuiltWorkout,
  type Equipment,
  type Exercise,
  type Id,
  type MixHistory,
  type MuscleGroup,
  type PlannedSession,
  type WorkoutSuggestion,
  type WorkoutTemplate,
} from '../core/index.ts';
import { AGAINST_CLOCK } from '../connectors/freeletics-coach/coach.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { goalFocus } from './goalFocus.ts';
import { gearAt } from './gearAt.ts';
import { loadJourneyFocus } from './journeyData.ts';
import { LENGTH_CHOICES, gearFor, hasIdeas, templatesFor } from './workout.ts';
import { historyFor } from './workoutHistory.ts';

export interface WorkoutOffers {
  /** The workouts for this session, best fit first. */
  suggestions: WorkoutSuggestion[];
  /** The workout with other exercises (#349); a new `turn` gives a new mix, `bare` one without gear. */
  mix: (template: WorkoutTemplate, now: readonly Id[], turn: number, bare?: boolean) => BuiltWorkout;
  /** What the person did before that decides between exercises in this workout (#357). */
  history: (template: WorkoutTemplate) => MixHistory;
  /** Nobody has said yet what is at home, so a workout in rounds may ask for it (#357). */
  asksGear: boolean;
  /** Muscle groups for the goal in front (#372). */
  goal: readonly MuscleGroup[];
  /** The open step of the person's skill needs gear that is not here, so no workout can hold it. */
  stepNeeds?: { step: Exercise; gear: Equipment[] };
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
    const [sessions, logs, focus, household, all, profile, places, earlier, sets] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between(range[0], range[1]).toArray(),
      db.loggedActivities.where('[profileId+start]').between(range[0], range[1]).toArray(),
      loadJourneyFocus(session.profileId, toIsoDate(new Date())),
      getHousehold(db),
      db.plannedSessions
        .where('[profileId+start]')
        .between([session.profileId, ''], [session.profileId, '\uffff'])
        .toArray(),
      db.profiles.get(session.profileId),
      db.places.toArray(),
      db.loggedActivities
        .where('[profileId+start]')
        .between([session.profileId, ''], [session.profileId, session.start])
        .toArray(),
      db.workoutSets.where('profileId').equals(session.profileId).toArray(),
    ]);
    const others = sessions.filter((s) => s.id !== session.id && ['accepted', 'done'].includes(s.status));
    return {
      others: [...others, ...logs.filter((l) => !l.plannedSessionId && !l.mergedIntoId)],
      focus,
      owned: gearFor(
        session.activityTypeId,
        places.find((p) => p.id === session.placeId)?.kind,
        gearAt(session, household?.gear, places, profile),
      ),
      asksGear: !household?.gear?.length && profile?.level !== 'beginner',
      level: profile?.level,
      goal: profile ? goalFocus(profile) : [],
      past: { sessions: all, logs: earlier, putOff: putOffBy(session.profileId, all, sets) },
      recent: recentWorkouts(all, session.profileId, session.id),
    };
  }, [session?.id, session?.profileId, session?.start, session?.placeId]);
  if (!session || !exercises || !week) return undefined;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const worked = new Set<MuscleGroup>(
    week.others.flatMap((s) =>
      'workout' in s && s.workout && !isStretching(s.workout)
        ? s.workout.exerciseIds.flatMap((id) => byId.get(id)?.primary ?? [])
        : ((activityCatalogue.find((a) => a.id === s.activityTypeId)?.muscleGroups ?? []) as MuscleGroup[]),
    ),
  );
  const step = week.focus && byId.get(week.focus.exerciseId);
  const { owned, recent, level, goal } = week;
  const lacking = step?.equipment.filter((q) => (HOME_GEAR as readonly string[]).includes(q) && !owned.includes(q));
  const history = historyFor(session, week.past, exercises);
  return {
    suggestions: suggestWorkouts({
      templates: templatesFor(session.activityTypeId, WORKOUT_TEMPLATES),
      inOrder: hasIdeas(session.activityTypeId),
      exercises,
      rules: knowledgeRules,
      worked,
      littleTime: session.durationMin <= LENGTH_CHOICES[0],
      step,
      owned,
      recent,
      level,
      historyFor: history,
      goal,
      hardKind: AGAINST_CLOCK.has(session.activityTypeId) ? session.activityTypeId : undefined,
    }),
    history,
    asksGear: week.asksGear,
    goal,
    ...(step && lacking?.length ? { stepNeeds: { step, gear: lacking } } : {}),
    mix: (template, now, turn, bare) => {
      const mixed = buildWorkout(template, exercises, knowledgeRules, [now, ...recent], {
        seed: seedOf(`${session.id} ${now.join()} ${turn}`),
        level,
        owned: bare ? [] : owned,
        history: history(template),
        goal,
      });
      // The open step of the journey stays in front, as in the suggestion.
      return step && now[0] === step.id
        ? startWorkoutWith(mixed, template, step, exercises, knowledgeRules, owned)
        : mixed;
    },
  };
}
