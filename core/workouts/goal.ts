import type { Exercise, MuscleGroup } from '../model/types.ts';

/**
 * Exercises for the goal in front (#372). Which muscle groups a sport needs is a sourced `focus` rule, those of a
 * skill come from its own steps; how many exercises of a workout are for them is a product choice.
 */

/** So many exercises of a workout are for the goal at most; the rest stays for the whole body. */
export const GOAL_EXERCISES = 3;
/** A workout with these groups is one for the whole body, where any group for the goal has its place. */
const WHOLE_BODY: readonly MuscleGroup[] = ['quads', 'chest', 'upperBack'];

export const isForGoal = (e: Pick<Exercise, 'primary'>, goal: readonly MuscleGroup[]): boolean =>
  e.primary.some((g) => goal.includes(g));

/** How many exercises are for the goal, up to `GOAL_EXERCISES`: more of them make no workout fit better. */
export const goalCount = (list: readonly Exercise[], goal: readonly MuscleGroup[]): number =>
  Math.min(GOAL_EXERCISES, list.filter((e) => isForGoal(e, goal)).length);

const family = (e: Exercise) => e.variantOf ?? e.id;

/**
 * Swaps exercises for ones that train the goal, until half of the workout or `GOAL_EXERCISES` are for it. An exercise
 * only gives way while another one still works its groups, at least along the way, so the major muscle groups stay and
 * the workout gets no longer. A workout for one part of the body stays one. Groups the workout trains least come first.
 */
export function withGoal(
  picked: readonly Exercise[],
  slots: readonly MuscleGroup[],
  goal: readonly MuscleGroup[],
  { options, withGear }: { options: readonly Exercise[]; withGear: (e: Exercise) => number },
): Exercise[] {
  const list = [...picked];
  const groups = goal.filter((g) => WHOLE_BODY.every((w) => slots.includes(w)) || slots.includes(g));
  const most = Math.min(GOAL_EXERCISES, Math.floor(list.length / 2));
  const works = (g: MuscleGroup) => list.filter((e) => e.primary.includes(g)).length;
  while (goalCount(list, groups) < most) {
    const at = list.findLastIndex(
      (e, i) =>
        !isForGoal(e, groups) &&
        e.primary
          .filter((g) => slots.includes(g))
          .every((g) => list.some((o, j) => j !== i && (o.primary.includes(g) || o.secondary.includes(g)))),
    );
    if (at < 0) return list;
    const next = [...groups]
      .sort((a, b) => works(a) - works(b))
      .flatMap((g) => {
        const fits = options.filter((e) => e.primary.includes(g) && !list.some((o) => family(o) === family(e)));
        return [...fits].sort((a, b) => withGear(b) - withGear(a));
      })[0];
    if (!next) return list;
    list[at] = next;
  }
  return list;
}
