import type {
  Exercise,
  Id,
  KnowledgeRule,
  Level,
  MoveRole,
  RoundsData,
  SessionWorkout,
  WorkoutTemplate,
} from '../model/types.ts';

/**
 * Mixes workouts from the exercise library (#349): a template says which kinds of exercises it wants, the numbers come
 * from its sourced rule, and a seed picks one of the many combinations. Which exercises go together is a product
 * choice, not a training rule. Deterministic: same inputs, same workout.
 */

/** Moves done for a time: a handful of them would be over before it began. */
const LIGHT: ReadonlySet<Id> = new Set(['jumping-jack', 'high-knees', 'mountain-climber', 'marching-knees']);
/** Slow or small moves: good in sets, but nothing to do against the clock. */
const SLOW: ReadonlySet<Id> = new Set([
  'arm-raises-tyi',
  'butterfly-superman',
  'good-morning',
  'heel-touches',
  'kneeling-kickback',
  'reverse-snow-angel',
  'scapular-push-up',
]);
const UPPER = new Set<string>(['chest', 'upperBack', 'shoulders', 'arms']);

/** What an exercise brings; undefined for one that does not suit a workout against the clock. */
export function roleOf(e: Exercise): MoveRole | undefined {
  // Holds have no repetitions, and one side after the other does not fit a round.
  if (e.hold || e.journeyOnly || e.sides === 'each' || SLOW.has(e.id)) return undefined;
  if (e.category === 'cardio') return LIGHT.has(e.id) ? 'light' : 'power';
  if (e.category === 'core') return e.primary.length > 0 ? 'core' : undefined;
  if (e.category !== 'strength' || e.primary.length === 0) return undefined;
  return e.primary.some((g) => UPPER.has(g)) ? 'upper' : 'legs';
}

/** Evenly spread numbers from 0 up to 1, the same for the same seed (mulberry32). */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number for a text, e.g. to start a mix from a person's last workouts (FNV-1a). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The sourced lengths and repetitions of a workout in rounds; undefined for every other one, or without the rule. */
export function roundsOf(template: WorkoutTemplate, rules: readonly KnowledgeRule[]): RoundsData | undefined {
  const rule = rules.find((r) => r.id === template.rounds?.ruleId);
  return rule?.part === 'rounds' ? rule.data : undefined;
}

/** What a session keeps of a workout: its exercises, and the repetitions of a round. */
export const workoutOf = ({ templateId, exerciseIds, reps }: SessionWorkout): SessionWorkout => ({
  templateId,
  exerciseIds,
  ...(reps ? { reps } : {}),
});

export interface MixOptions {
  exercises: readonly Exercise[];
  seed: number;
  /** The person's workouts, latest first: what was in the last one waits where something else fits. */
  recent?: readonly (readonly Id[])[];
  level?: Level | undefined;
}

/** Exercises for one of the template's mixes, one per role and never two of the same family. */
export function mixExercises(
  mixes: readonly (readonly MoveRole[])[],
  { exercises, seed, recent = [], level }: MixOptions,
): Id[] {
  const random = randomFrom(seed);
  const beginner = level === 'beginner';
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const easierForms = new Set(
    exercises.flatMap((e) => (e.easierId && byId.get(e.easierId)?.variantOf === e.id ? [e.easierId] : [])),
  );
  // Beginners get the easier form of an exercise, everyone else the exercise itself (the page names the easier one).
  const pool = exercises.filter(
    (e) =>
      e.equipment.every((q) => q === 'none' || q === 'mat') &&
      // A harder form is a step the person takes themselves, never a surprise (#105).
      !(e.variantOf && e.easierId === e.variantOf) &&
      (beginner ? !(e.easierId && byId.has(e.easierId)) : !easierForms.has(e.id)),
  );
  const last = new Set(recent[0] ?? []);
  const family = (e: Exercise) => e.variantOf ?? e.id;
  const picked: Exercise[] = [];
  for (const role of shuffled(mixes, random)[0] ?? []) {
    const fits = shuffled(pool, random).filter(
      (e) => roleOf(e) === role && !picked.some((p) => family(p) === family(e)),
    );
    const next = fits.find((e) => !last.has(e.id)) ?? fits[0];
    if (next) picked.push(next);
  }
  return picked.map((e) => e.id);
}

/** The repetitions of a round: beginners get the gentlest set of the rule, others one of its sets. */
export function mixReps(data: RoundsData, count: number, seed: number, level?: Level): number[] {
  const set = level === 'beginner' ? 0 : Math.floor(randomFrom(seed ^ 0x5bd1e995)() * data.reps.length);
  return data.reps[set]!.slice(0, count);
}
