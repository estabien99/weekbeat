import {
  addMicroSet,
  removePracticeSet,
  type Exercise,
  type Id,
  type IsoDate,
  type JourneyProgress,
  type JourneyStepProgress,
  type PracticeSet,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { db } from './db.ts';
import { amountOf } from './quickSet.ts';

/** What a set just done means for the skill (#288). */
export interface SetStep {
  exercise: Exercise;
  /** The step is still open: what it asks for now. */
  now?: JourneyStepProgress;
  /** The step was met today: what can be learnt next, absent at a fork or at the end. */
  opened?: { next?: Exercise };
  /** The step moves on by doing more, so the number matters. */
  counts: boolean;
}

const byId = (id?: Id) => exerciseLibrary.find((e) => e.id === id);

/** Nothing for sets of an exercise that is no open step of the skill and was none today. */
export function setStep(progress: JourneyProgress | undefined, exerciseId: Id, today: IsoDate): SetStep | undefined {
  const at = progress?.steps.findIndex(
    (s) => s.step.exerciseId === exerciseId && (s.state === 'now' || s.doneOn === today),
  );
  const sp = at === undefined || at < 0 ? undefined : progress!.steps[at];
  const exercise = byId(exerciseId);
  if (!sp || !exercise) return undefined;
  if (sp.state === 'now') return { exercise, now: sp, counts: sp.step.goal.kind === 'beat' };
  const next = byId(progress!.current === undefined ? undefined : progress!.steps[progress!.current]!.step.exerciseId);
  return { exercise, opened: next ? { next } : {}, counts: false };
}

/** The last set of today, apart from tests and practice blocks, of one of the exercises. */
export const lastSetToday = (
  sets: readonly PracticeSet[],
  exerciseIds: readonly Id[],
  today: IsoDate,
): PracticeSet | undefined =>
  sets
    .filter(
      (s) => s.at.startsWith(today) && !s.test && !s.blockId && s.exerciseId && exerciseIds.includes(s.exerciseId),
    )
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);

/** Writes the number of a set that is already in; the set keeps its time. Returns the set that has it now. */
export const nameAmount = (set: PracticeSet, exercise: Exercise, value: number): Promise<Id> =>
  db.transaction('rw', db.profiles, db.practiceSets, async () => {
    const { profileId, at, source } = set;
    const id = await addMicroSet(db, { profileId, exerciseId: exercise.id, at, source, ...amountOf(exercise, value) });
    await removePracticeSet(db, set.id);
    return id;
  });
