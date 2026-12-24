import { doseFor } from '../knowledge.ts';
import type { Exercise, Id, KnowledgeRule, MuscleGroup, WorkoutTemplate } from '../model/types.ts';

export interface BuiltWorkout {
  templateId: Id;
  exerciseIds: Id[];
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

/**
 * Fills the template's slots in order: each takes an exercise not yet in the workout that works the slot's group
 * as a primary muscle, the most focused first (fewest primary groups), then by id. A slot nothing fills is
 * skipped. Deterministic: same inputs, same workout.
 */
export function buildWorkout(
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
): BuiltWorkout {
  const pool = usableExercises(template, exercises, rules).sort(
    (a, b) => a.primary.length - b.primary.length || a.id.localeCompare(b.id),
  );
  const picked: Exercise[] = [];
  for (const group of template.slots) {
    const next = pool.find((e) => !picked.includes(e) && e.primary.includes(group));
    if (next) picked.push(next);
  }
  const worked = new Set(picked.flatMap((e) => e.primary));
  return {
    templateId: template.id,
    exerciseIds: picked.map((e) => e.id),
    missing: [...new Set(template.slots)].filter((g) => !worked.has(g)),
  };
}

/**
 * The same workout, starting with a given exercise (the person's journey step, #177): it takes the place of its own
 * family or, without one, of the first exercise that works the same muscle group, so the workout gets no longer.
 * Unchanged when the exercise does not fit the template: other category or equipment, a hold or no sourced dose.
 */
export function startWorkoutWith(
  built: BuiltWorkout,
  template: WorkoutTemplate,
  exercise: Exercise,
  exercises: readonly Exercise[],
  rules: readonly KnowledgeRule[],
): BuiltWorkout {
  const allowed = new Set<string>(['none', ...template.equipment]);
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
