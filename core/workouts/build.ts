import { doseFor } from '../knowledge.ts';
import { familyLevels } from '../micro/index.ts';
import { intervalsOf } from './intervals.ts';
import { goalCount, withGoal } from './goal.ts';
import type { MixHistory } from './history.ts';
import { mixExercises, mixReps, randomFrom, roundsOf, seedOf, shuffled } from './mix.ts';
import {
  HOME_GEAR,
  type Equipment,
  type Exercise,
  type Id,
  type KnowledgeRule,
  type Level,
  type MuscleGroup,
  type PlannedSession,
  type WorkoutTemplate,
} from '../model/types.ts';

/** The gear from `HOME_GEAR` that a workout's exercises need; with any, it can only be planned where that gear is. */
export function gearOf(exerciseIds: readonly Id[], exercises: readonly Exercise[]): Equipment[] {
  const used = new Set(exercises.filter((e) => exerciseIds.includes(e.id)).flatMap((e) => e.equipment));
  return HOME_GEAR.filter((g) => used.has(g));
}

export interface BuildOptions {
  /** Mixes the workout anew. */
  seed?: number;
  level?: Level | undefined;
  /** The gear at home, for workouts in rounds (#357). */
  owned?: readonly Equipment[] | undefined;
  /** What the person did before (#357). */
  history?: MixHistory | undefined;
  /** Muscle groups for the person's goal, the most important first (#372). Workouts against the clock leave it out. */
  goal?: readonly MuscleGroup[] | undefined;
}

export interface BuiltWorkout {
  templateId: Id;
  exerciseIds: Id[];
  /** Repetitions per round, one for each exercise (workouts in rounds). */
  reps?: number[];
  /** Template groups no usable exercise works (the screen says so instead of pretending). */
  missing: MuscleGroup[];
}

/**
 * Exercises a template may use: its categories and equipment, a sourced dose for the category, not a hold
 * (no hold dose yet), at least one primary muscle group, not the easier variant of another usable exercise (the
 * screen offers that variant instead), not a variant of a usable main exercise (`variantOf`) and not a journey's own
 * step (`journeyOnly`).
 */
export function usableExercises(
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
): Exercise[] {
  const allowed = new Set<string>(['none', ...template.equipment]);
  const usable = exercises.filter(
    (e) =>
      template.categories.includes(e.category) &&
      !e.hold &&
      !e.journeyOnly &&
      e.primary.length > 0 &&
      e.equipment.every((q) => allowed.has(q)) &&
      doseFor(e.category, rules) !== undefined,
  );
  const ids = new Set(usable.map((e) => e.id));
  const mains = usable.filter((e) => !(e.variantOf && ids.has(e.variantOf)));
  const easier = new Set(mains.flatMap((e) => (e.easierId ? [e.easierId] : [])));
  return mains.filter((e) => !easier.has(e.id));
}

/** The variants of a main exercise that are neither easier nor harder than it and fit the template by themselves. */
function sameLevel(
  main: Exercise,
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
): Exercise[] {
  const variants = exercises.filter((e) => e.variantOf === main.id);
  if (variants.length === 0) return [];
  const levels = familyLevels(main.id, exercises);
  return usableExercises(template, variants, rules)
    .filter((e) => levels.get(e.id) === 0)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * The exercises of a person's workouts, latest first, so the next workout can take turns with them. Sessions they let
 * go do not count; `exceptId` leaves out the session the workout is for.
 */
export function recentWorkouts(sessions: readonly PlannedSession[], profileId: Id, exceptId?: Id): Id[][] {
  return sessions
    .filter(
      (s) =>
        s.profileId === profileId &&
        s.id !== exceptId &&
        (s.status === 'done' || s.status === 'accepted' || s.status === 'proposed'),
    )
    .sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id))
    .flatMap((s) => (s.workout && !s.workout.run ? [s.workout.exerciseIds] : []));
}

/** A third of slow moves, then holds; the ones that were longest ago come first. */
function stretchRound(
  templateId: Id,
  { ruleId, moves, holds, count }: NonNullable<WorkoutTemplate['stretches']>,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
  recent: readonly (readonly Id[])[],
  seed: number | undefined,
): BuiltWorkout {
  if (!rules.some((r) => r.id === ruleId && r.part === 'stretch')) return { templateId, exerciseIds: [], missing: [] };
  const ago = (id: Id) => {
    const i = recent.findIndex((ids) => ids.includes(id));
    return i < 0 ? recent.length : i;
  };
  const turn = (ids: readonly Id[], n: number) => {
    const known = ids.filter((id) => exercises.some((e) => e.id === id));
    const mixed = seed === undefined ? [...known] : shuffled(known, randomFrom(seed));
    return mixed.sort((a, b) => ago(b) - ago(a)).slice(0, n);
  };
  const first = turn(moves, Math.round(count / 3));
  return { templateId, exerciseIds: [...first, ...turn(holds, count - first.length)], missing: [] };
}

/**
 * Fills the template's slots in order: each takes an exercise not yet in the workout that works the slot's group
 * as a primary muscle, ones with the template's own gear first, then the most focused (fewest primary groups), then by id. A slot nothing fills is
 * skipped. With `recent` workouts (latest first) each slot then goes to the exercise used longest ago (#230), never to
 * one another slot has and never away from the template's gear, so the workout keeps its length and its groups. Where
 * a main exercise fits, its variants of the same level (e.g. the wide push-up) take turns with it too (#105).
 * A workout against the clock (timed or in rounds, #349) is mixed by the roles of its exercises, and there is none
 * without its sourced numbers. With a `seed` any workout is mixed anew: chance decides between the exercises that fit,
 * and the ones of the latest workout come last.
 * With a `goal`, up to three exercises are for its muscle groups (`withGoal`). Beginners get the easier form, as in a
 * workout against the clock.
 * Taking turns is a product choice, not a training rule. Deterministic: same inputs, same workout.
 */
export function buildWorkout(
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
  recent: readonly (readonly Id[])[] = [],
  { seed, level, owned, history, goal = [] }: BuildOptions = {},
): BuiltWorkout {
  const { timed, rounds, stretches } = template;
  if (stretches) return stretchRound(template.id, stretches, exercises, rules, recent, seed);
  if (timed || rounds) {
    const known = new Set(exercises.map((e) => e.id));
    const numbers = rounds && roundsOf(template, rules);
    if (!numbers && !intervalsOf(template, rules)) return { templateId: template.id, exerciseIds: [], missing: [] };
    // Its own exercises come first; once they had their turn, it is a new mix every time.
    const own = timed?.exerciseIds?.filter((id) => known.has(id)) ?? [];
    if (own.length > 0 && seed === undefined && !recent.some((ids) => ids.join() === own.join()))
      return { templateId: template.id, exerciseIds: own, missing: [] };
    const from = seed ?? seedOf(`${template.id} ${recent.length} ${(recent[0] ?? []).join()}`);
    const exerciseIds = mixExercises((timed ?? rounds)!.mixes, {
      exercises,
      seed: from,
      recent,
      level,
      // No source for going all-out with weights, so the timed ones stay without (#357).
      owned: rounds ? owned : [],
      history,
    });
    const reps = numbers && mixReps(numbers, exerciseIds.length, from, level, history?.small);
    return { templateId: template.id, exerciseIds, ...(reps ? { reps } : {}), missing: [] };
  }
  const { gear } = template;
  const withGear = (e: Exercise) => Number(gear !== undefined && e.equipment.includes(gear));
  const pool = usableExercises(template, exercises, rules).sort(
    (a, b) => withGear(b) - withGear(a) || a.primary.length - b.primary.length || a.id.localeCompare(b.id),
  );
  /** What the person keeps swapping or leaving out comes only where nothing else fits. */
  const off = (e: Exercise) => Number(history?.putOff?.has(e.id) ?? false);
  const picked: Exercise[] = [];
  const groups: MuscleGroup[] = [];
  for (const group of template.slots) {
    const fits = pool.filter((e) => !picked.includes(e) && e.primary.includes(group));
    const next = fits.find((e) => !off(e)) ?? fits[0];
    if (!next) continue;
    picked.push(next);
    groups.push(group);
  }
  // How many workouts ago an exercise was last used; never counts as longest ago.
  const ago = (e: Exercise) => {
    const i = recent.findIndex((ids) => ids.includes(e.id));
    return i < 0 ? recent.length : i;
  };
  const family = (e: Exercise) => e.variantOf ?? e.id;
  const turns = pool.flatMap((e) => [
    { e, main: e },
    ...sameLevel(e, template, exercises, rules).map((v) => ({ e: v, main: e })),
  ]);
  const inLast = (e: Exercise) => Number(recent[0]?.includes(e.id) ?? false);
  const random = seed === undefined ? undefined : randomFrom(seed);
  groups.forEach((group, i) => {
    const current = picked[i]!;
    if (random) {
      const fits = shuffled(turns, random).filter(
        ({ e, main }) =>
          !picked.some((p, j) => j !== i && family(p) === family(e)) &&
          main.primary.includes(group) &&
          e.primary.includes(group) &&
          withGear(e) === withGear(current),
      );
      const [next] = fits.sort((a, b) => off(a.e) - off(b.e) || inLast(a.e) - inLast(b.e));
      if (next) picked[i] = next.e;
      return;
    }
    for (const { e, main } of turns)
      if (
        !picked.some((p, j) => p === e || (j !== i && family(p) === family(e))) &&
        main.primary.includes(group) &&
        e.primary.includes(group) &&
        withGear(e) === withGear(current) &&
        (off(e) < off(picked[i]!) || (off(e) === off(picked[i]!) && ago(e) > ago(picked[i]!)))
      )
        picked[i] = e;
  });
  const order = turns.map(({ e }) => e).filter((e) => !off(e));
  const list = withGoal(picked, template.slots, goal, {
    // Longest ago first; with a seed, chance decides and the last workout's come last.
    options: random
      ? shuffled(order, random).sort((a, b) => inLast(a) - inLast(b))
      : order.sort((a, b) => ago(b) - ago(a)),
    withGear,
  }).map((e, _, all) => {
    const easier = level === 'beginner' ? exercises.find((x) => x.id === e.easierId) : undefined;
    const fits = easier && usableExercises(template, [easier], rules).length > 0 && !all.includes(easier);
    return fits ? easier : e;
  });
  const worked = new Set(list.flatMap((e) => e.primary));
  return {
    templateId: template.id,
    exerciseIds: list.map((e) => e.id),
    missing: [...new Set(template.slots)].filter((g) => !worked.has(g)),
  };
}

/**
 * The same workout, starting with a given exercise (the person's journey step, #177): it takes the place of its own
 * family or, without one, of the first exercise that works the same muscle group, so the workout gets no longer.
 * Unchanged when the exercise does not fit the template: other category, equipment neither in it nor `owned`, a hold or no sourced dose.
 */
export function startWorkoutWith(
  built: BuiltWorkout,
  template: WorkoutTemplate,
  exercise: Exercise,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
  owned: readonly Equipment[] = [],
): BuiltWorkout {
  const allowed = new Set<string>(['none', ...template.equipment, ...owned]);
  const fits =
    template.categories.includes(exercise.category) &&
    !exercise.hold &&
    exercise.primary.some((g) => template.slots.includes(g)) &&
    exercise.equipment.every((q) => allowed.has(q)) &&
    doseFor(exercise.category, rules) !== undefined;
  if (!fits) return built;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const family = (e: Exercise) => e.variantOf ?? e.id;
  const others = built.exerciseIds.flatMap((id) => byId.get(id) ?? []);
  const replaced =
    others.find((e) => e.id === exercise.id) ??
    others.find((e) => family(e) === family(exercise)) ??
    others.find((e) => e.primary.some((g) => exercise.primary.includes(g)));
  const exerciseIds = [exercise.id, ...built.exerciseIds.filter((id) => id !== replaced?.id)];
  const worked = new Set([exercise, ...others.filter((e) => e !== replaced)].flatMap((e) => e.primary));
  return {
    templateId: built.templateId,
    exerciseIds,
    missing: [...new Set(template.slots)].filter((g) => !worked.has(g)),
  };
}

export interface WorkoutSuggestion {
  template: WorkoutTemplate;
  built: BuiltWorkout;
  /** Muscle groups of the workout that nothing else in the week works. */
  fresh: MuscleGroup[];
}

/**
 * Every workout the person can pick for a session (#155), best fit first: workouts that need gear the household does not have last, short
 * ones first when time is short (else after the others), the hard timed one after both,  then the ones with exercises for the goal, then the most muscle groups the week still lacks, then
 * template order. `worked`: groups the week's other sessions work. Deterministic: same inputs, same order.
 */
export function suggestWorkouts(input: {
  templates: readonly WorkoutTemplate[];
  exercises: readonly Exercise[];
  rules: readonly KnowledgeRule[];
  worked: ReadonlySet<MuscleGroup>;
  littleTime?: boolean;
  /** The open step of the person's journey: workouts start with it where it fits (#177). */
  step?: Exercise;
  /** The household's gear at home. */
  owned?: readonly Equipment[];
  /** The person's other workouts (`recentWorkouts`): exercises take turns. */
  recent?: readonly (readonly Id[])[];
  level?: Level | undefined;
  /** The session asks for a workout against the clock (an AMRAP, HIIT …, #349): those come first, its own kind before. */
  hardKind?: Id | undefined;
  /** What the person did before, for each workout (#357). */
  historyFor?: (template: WorkoutTemplate) => MixHistory | undefined;
  /** The templates are in the order that suits the session: only missing gear changes it (#372). */
  inOrder?: boolean;
  /** Muscle groups for the goal: workouts with room for them come before the others (#372). */
  goal?: readonly MuscleGroup[];
}): WorkoutSuggestion[] {
  const { exercises, rules, worked, step, littleTime = false, owned = [], recent, level, hardKind, goal = [] } = input;
  const againstClock = (t: WorkoutTemplate) => Number(!!t.timed || !!t.rounds);
  const ownKind = (t: WorkoutTemplate) => Number(t.activityTypeId === hardKind);
  const lacksGear = (t: WorkoutTemplate) => Number(t.gear !== undefined && !owned.includes(t.gear));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const forGoal = ({ template, built }: WorkoutSuggestion) =>
    againstClock(template) || template.stretches
      ? 0
      : goalCount(
          built.exerciseIds.flatMap((id) => byId.get(id) ?? []),
          goal,
        );
  return input.templates
    .flatMap((template) => {
      const plain = buildWorkout(template, exercises, rules, recent, {
        level,
        owned,
        history: input.historyFor?.(template),
        goal,
      });
      if (plain.exerciseIds.length === 0) return [];
      const built = step ? startWorkoutWith(plain, template, step, exercises, rules, owned) : plain;
      const groups = [...new Set(built.exerciseIds.flatMap((id) => byId.get(id)?.primary ?? []))];
      return [{ template, built, fresh: template.stretches ? [] : groups.filter((g) => !worked.has(g)) }];
    })
    .sort(
      (a, b) =>
        lacksGear(a.template) - lacksGear(b.template) ||
        (input.inOrder ? input.templates.indexOf(a.template) - input.templates.indexOf(b.template) : 0) ||
        (hardKind === undefined ? 1 : -1) * (againstClock(a.template) - againstClock(b.template)) ||
        ownKind(b.template) - ownKind(a.template) ||
        Number(!!a.template.short !== littleTime) - Number(!!b.template.short !== littleTime) ||
        forGoal(b) - forGoal(a) ||
        b.fresh.length - a.fresh.length,
    );
}

/**
 * Exercises that can take the place of one in a workout (#155). They keep what only this exercise brings to the
 * workout (else they share one of its muscle groups), fit the template's or the `owned` equipment, have a sourced dose, and neither they
 * nor a variant of them is in the workout yet. Variants of the same exercise come first.
 */
export function swapOptions(
  exerciseId: Id,
  exerciseIds: readonly Id[],
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
  owned: readonly Equipment[] = [],
): Exercise[] {
  const current = exercises.find((e) => e.id === exerciseId);
  if (!current) return [];
  const allowed = new Set<string>(['none', ...template.equipment, ...owned]);
  const family = (e: Exercise) => e.variantOf ?? e.id;
  const rest = exercises.filter((e) => e.id !== exerciseId && exerciseIds.includes(e.id));
  const only = current.primary.filter((g) => template.slots.includes(g) && !rest.some((e) => e.primary.includes(g)));
  const keeps = (e: Exercise) =>
    only.length > 0 ? only.every((g) => e.primary.includes(g)) : e.primary.some((g) => current.primary.includes(g));
  const other = (e: Exercise) => Number(family(e) !== family(current));
  return exercises
    .filter(
      (e) =>
        !exerciseIds.includes(e.id) &&
        !e.hold &&
        !e.journeyOnly &&
        template.categories.includes(e.category) &&
        keeps(e) &&
        !rest.some((r) => family(r) === family(e)) &&
        e.equipment.every((q) => allowed.has(q)) &&
        doseFor(e.category, rules) !== undefined,
    )
    .sort((a, b) => other(a) - other(b) || a.id.localeCompare(b.id));
}
