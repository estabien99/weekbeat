import {
  MICRO_ROUTINES,
  breakDone,
  type Lang,
  type LoggedActivity,
  type PlannedSnack,
  type PracticeSet,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { lastSetToday } from './setDone.ts';

/** What stands on a day: the exercise, or the short break (#288). */
export const snackName = (s: Pick<PlannedSnack, 'exerciseId' | 'routineId'>, lang: Lang): string =>
  (s.routineId !== undefined ? MICRO_ROUTINES : exerciseLibrary).find((x) => x.id === (s.routineId ?? s.exerciseId))
    ?.name[lang] ?? '';

/** Done is derived from what was logged that day, never stored. */
export const snackDone = (s: PlannedSnack, logs: readonly LoggedActivity[], sets: readonly PracticeSet[]): boolean =>
  (s.routineId !== undefined ? breakDone(s, logs) : lastSetToday(sets, [s.exerciseId], s.on)) !== undefined;
