import { STUCK_TRIES, isStuck, stepNow, type Exercise, type JourneyProgress, type PracticeSet } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';

/** Another way for a day when the open step does not work, or does not move on (#372). */
export interface EasierStep {
  exercise: Exercise;
  /** `easier`: an easier form of the same exercise; `before`: the step before it, which the person can do. */
  kind: 'easier' | 'before';
  /** Why: a few days without more, or no number yet, so nobody knows whether it works at all. */
  why: 'stuck' | 'untried';
  /** It comes first: they took it since the step opened. Every few days the step itself comes first again. */
  leads: boolean;
}

/** Never instead of the step for good, and never as something to catch up on. */
export function easierStep(
  progress: JourneyProgress | undefined,
  sets: readonly Pick<PracticeSet, 'exerciseId' | 'at'>[],
): EasierStep | undefined {
  const sp = stepNow(progress);
  if (!progress || !sp || sp.step.goal.kind !== 'beat') return undefined;
  const stuck = isStuck(sp);
  if (!stuck && sp.best) return undefined;
  const byId = (id: string | undefined) => exerciseLibrary.find((e) => e.id === id);
  const last = progress.steps[progress.steps.indexOf(sp) - 1];
  const easier = byId(byId(sp.step.exerciseId)?.easierId);
  const exercise = easier ?? byId(last?.step.exerciseId);
  if (!exercise) return undefined;
  const opened = last?.doneOn;
  const since = sets.filter((s) => s.exerciseId === exercise.id && (!opened || s.at.slice(0, 10) > opened));
  const days = new Set(since.map((s) => s.at.slice(0, 10))).size;
  return {
    exercise,
    kind: easier ? 'easier' : 'before',
    why: stuck ? 'stuck' : 'untried',
    // Nobody stays on the easier one just because it stands there.
    leads: !sp.best && days % STUCK_TRIES !== 0,
  };
}
