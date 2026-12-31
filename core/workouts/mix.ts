import {
  HOME_GEAR,
  type Equipment,
  type Exercise,
  type Id,
  type KnowledgeRule,
  type Level,
  type MoveRole,
  type RoundsData,
  type SessionWorkout,
  type WorkoutTemplate,
} from '../model/types.ts';
import type { MixHistory } from './history.ts';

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
export const workoutOf = ({ templateId, exerciseIds, reps, run }: SessionWorkout): SessionWorkout => ({
  templateId,
  exerciseIds,
  ...(reps ? { reps } : {}),
  ...(run ? { run } : {}),
});

export interface MixOptions {
  exercises: readonly Exercise[];
  seed: number;
  /** The person's workouts, latest first: what was in the last one waits where something else fits. */
  recent?: readonly (readonly Id[])[];
  level?: Level | undefined;
  /** What is at home (#357): some of the workouts then use one kind of it. Nothing to fetch without it. */
  owned?: readonly Equipment[] | undefined;
  history?: MixHistory | undefined;
}

/** So many tries to find a mix that leaves the muscle groups of the day before alone. */
const TRIES = 8;

/**
 * Exercises for one of the template's mixes, one per role and never two of the same family. With muscle groups at work
 * the day before, the first of a few mixes that uses them least.
 */
export function mixExercises(mixes: readonly (readonly MoveRole[])[], options: MixOptions): Id[] {
  const tired = options.history?.tired;
  const strain = (list: readonly Exercise[]) => list.filter((e) => e.primary.some((g) => tired?.has(g))).length;
  let best = draw(mixes, options, options.seed);
  for (let i = 1; i < TRIES && strain(best) > 0; i++) {
    const next = draw(mixes, options, options.seed + i * 7919);
    if (next.length >= best.length && strain(next) < strain(best)) best = next;
  }
  return best.map((e) => e.id);
}

function draw(
  mixes: readonly (readonly MoveRole[])[],
  { exercises, recent = [], level, owned = [], history }: MixOptions,
  seed: number,
): Exercise[] {
  const random = randomFrom(seed);
  const beginner = level === 'beginner';
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const easierForms = new Set(
    exercises.flatMap((e) => (e.easierId && byId.get(e.easierId)?.variantOf === e.id ? [e.easierId] : [])),
  );
  // Beginners get the easier form of an exercise, everyone else the exercise itself (the page names the easier one).
  const suits = exercises.filter(
    (e) =>
      // A harder form is a step the person takes themselves, never a surprise (#105).
      !(e.variantOf && e.easierId === e.variantOf) &&
      (beginner ? !(e.easierId && byId.has(e.easierId)) : !easierForms.has(e.id)),
  );
  const bare = (e: Exercise) => e.equipment.every((q) => q === 'none' || q === 'mat');
  const uses = (e: Exercise, gear: Equipment) =>
    e.equipment.includes(gear) && e.equipment.every((q) => q === 'none' || q === 'mat' || q === gear);
  const roles = shuffled(mixes, random)[0] ?? [];
  // One kind of gear at most, so nobody changes it while the clock runs. Beginners learn moves with weights in sets
  // first, without a clock (a product choice).
  const kinds = beginner
    ? []
    : HOME_GEAR.filter((g) => owned.includes(g) && suits.some((e) => uses(e, g) && roles.includes(roleOf(e)!)));
  // Without gear there is nothing to draw, so those mixes stay what they were.
  const gear = kinds.length > 0 ? kinds[Math.floor(random() * (kinds.length + 1))] : undefined;
  const pool = suits.filter((e) => bare(e) || (gear !== undefined && uses(e, gear)));
  const last = new Set(recent[0] ?? []);
  const family = (e: Exercise) => e.variantOf ?? e.id;
  const picked: Exercise[] = [];
  let geared = gear === undefined;
  for (const role of roles) {
    const fits = shuffled(pool, random).filter(
      (e) => roleOf(e) === role && !picked.some((p) => family(p) === family(e)),
    );
    // The gear is used at least once; after that it is one of many.
    const first = geared ? [] : fits.filter((e) => uses(e, gear!) && !history?.putOff?.has(e.id));
    const choice = first.length > 0 ? first : fits;
    // Last in line: what the person keeps leaving out, then tired muscles, then the exercises of the last workout.
    const wait = (e: Exercise) =>
      (history?.putOff?.has(e.id) ? 4 : 0) +
      (e.primary.some((g) => history?.tired?.has(g)) ? 2 : 0) +
      (last.has(e.id) ? 1 : 0);
    const [next] = [...choice].sort((a, b) => wait(a) - wait(b));
    if (!next) continue;
    picked.push(next);
    geared ||= uses(next, gear!);
  }
  return picked;
}

/** The repetitions of a round: beginners get the gentlest set of the rule, others one of its sets. `small`: the gentlest too. */
export function mixReps(data: RoundsData, count: number, seed: number, level?: Level, small?: boolean): number[] {
  const set = level === 'beginner' || small ? 0 : Math.floor(randomFrom(seed ^ 0x5bd1e995)() * data.reps.length);
  return data.reps[set]!.slice(0, count);
}
