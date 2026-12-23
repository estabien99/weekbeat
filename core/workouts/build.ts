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
