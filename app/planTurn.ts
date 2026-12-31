import {
  buildWorkout,
  recentWorkouts,
  runAt,
  runMinutes,
  seedOf,
  walkRunOf,
  workoutOf,
  workoutTemplate,
  type Equipment,
  type I18nText,
  type Id,
  type IsoDate,
  type Path,
  type PathProgress,
  type PathStep,
  type PlanInput,
  type PlannedSession,
  type Profile,
  type SessionWorkout,
  type WorkoutTemplate,
} from '../core/index.ts';
import { knowledgeRules } from '../knowledge/index.ts';
import { historyFor } from './workoutHistory.ts';
import { goalFocus } from './goalFocus.ts';
import { gearAt } from './gearAt.ts';
import type { SportDay } from './sportDays.ts';

/** Where the person is in a plan over a few weeks (#351): the open step and when it began. */
export interface PlanTurn {
  path: Path;
  step: PathStep;
  /** The first day that counts for the step. */
  from: IsoDate;
  /** The day the plan was plugged in. */
  since: IsoDate;
}

/** What a session of a plan is: its workout, mixed for this day. */
export interface PlannedWorkout {
  activityTypeId: Id;
  workout: SessionWorkout;
  minutes: number;
  why: I18nText;
}

/** How many weeks a plan has, and in which one the person is. */
export const planLength = (path: Path): number =>
  path.steps.reduce((n, { goal }) => n + ('weeks' in goal ? goal.weeks : 0), 0);
export function planWeek({ path, steps, current }: PathProgress): number | undefined {
  if (current === undefined) return undefined;
  const before = planLength({ ...path, steps: path.steps.slice(0, current) });
  return before + (steps[current]!.weeksMet ?? 0) + 1;
}

/** The most days a plan asks for in one week. */
export const planDays = (path: Path): number =>
  Math.max(...path.steps.map(({ goal }) => (goal.kind === 'days' ? goal.days : 0)));

/** The workouts of a step the person has everything for; those that need nothing are always there. */
export function workoutsOf(step: PathStep, gear: readonly Equipment[] = []): WorkoutTemplate[] {
  const all = (step.workouts ?? []).flatMap((id) => workoutTemplate(id) ?? []);
  const fits = all.filter((w) => !w.gear || gear.includes(w.gear));
  // Whoever has weights at home trains with them, and the one without takes a turn only where nothing else is left.
  const own = fits.filter((w) => w.gear);
  return own.length > 0 ? own : fits;
}

/**
 * Gives the days of a plan their workouts (#351): the step's workouts take turns, each one mixed anew, and never longer
 * than the time that was found. Same days, same workouts, so what is shown before the yes is what is planned.
 */
export function withWorkouts(
  days: readonly SportDay[],
  turn: PlanTurn,
  profile: Profile,
  {
    anchors,
    gear,
    places = [],
    logs = [],
    putOff,
    exercises = [],
  }: Pick<PlanInput, 'anchors' | 'gear' | 'putOff' | 'exercises'> & Partial<Pick<PlanInput, 'places' | 'logs'>>,
): SportDay[] {
  const workouts = workoutsOf(turn.step, gear);
  if (workouts.length === 0) return [...days];
  const recent = recentWorkouts(anchors, profile.id);
  const known = putOff?.find((p) => p.profileId === profile.id)?.exerciseIds ?? new Set<Id>();
  // Those of this step the person has already, done or planned.
  const had = anchors.filter(
    (s: PlannedSession) =>
      s.profileId === profile.id &&
      s.start.slice(0, 10) >= turn.from &&
      (s.status === 'accepted' || s.status === 'done') &&
      turn.step.workouts!.includes(s.workout?.templateId ?? ''),
  ).length;
  return days.map((day, i) => {
    const template = workouts[(had + i) % workouts.length]!;
    const why: I18nText = { de: `Teil von „${turn.path.name.de}“.`, en: `Part of “${turn.path.name.en}”.` };
    // A run of a sourced week is as long as it is (#354); the runs of a week come in their order.
    const runs = walkRunOf(template, knowledgeRules);
    if (runs) {
      const week = turn.step.runWeek ?? 1;
      const run = { week, turn: ((had + i) % runs.weeks[week - 1]!.length) + 1 };
      const minutes = runMinutes(runs, runAt(runs, run));
      const workout = { templateId: template.id, exerciseIds: [], run };
      return { ...day, durationMin: minutes, plan: { activityTypeId: template.activityTypeId, workout, minutes, why } };
    }
    const built = buildWorkout(template, exercises, knowledgeRules, recent, {
      seed: seedOf(`${turn.path.id} ${turn.since} ${day.on} ${had + i}`),
      level: profile.level,
      // Without a place in it, a day found here is at home; on a day away nothing is to hand.
      owned: gearAt({ start: day.on, placeId: day.offer?.session.placeId }, gear, places, profile),
      history: historyFor(
        { profileId: profile.id, start: `${day.on}T${day.time}` },
        { sessions: anchors, logs, putOff: known },
        exercises,
      )(template),
      goal: goalFocus(profile),
    });
    if (built.exerciseIds.length === 0) return day;
    recent.unshift(built.exerciseIds);
    const minutes = Math.min(day.durationMin, turn.step.minutes ?? day.durationMin);
    const plan: PlannedWorkout = {
      activityTypeId: template.activityTypeId,
      workout: workoutOf(built),
      minutes,
      why,
    };
    return { ...day, durationMin: minutes, plan };
  });
}
