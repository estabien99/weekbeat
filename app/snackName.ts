import { MICRO_ROUTINES, type Lang, type PlannedSnack } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';

/** What stands on a day: the exercise, or the short break (#288). */
export const snackName = (s: Pick<PlannedSnack, 'exerciseId' | 'routineId'>, lang: Lang): string =>
  (s.routineId !== undefined ? MICRO_ROUTINES : exerciseLibrary).find((x) => x.id === (s.routineId ?? s.exerciseId))
    ?.name[lang] ?? '';
