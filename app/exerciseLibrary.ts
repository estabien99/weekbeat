import { useLiveQuery } from 'dexie-react-hooks';
import { allExercises, type Exercise, type ExerciseLicence, type Lang } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { db } from './db.ts';

/** Library entries plus own and imported ones, sorted by name in the UI language; undefined while loading. */
export function useExercises(lang: Lang): Exercise[] | undefined {
  const custom = useLiveQuery(() => db.customExercises.toArray(), []);
  if (!custom) return undefined;
  return sortByName(allExercises(exerciseLibrary, custom), lang);
}

export const sortByName = (list: Exercise[], lang: Lang) =>
  [...list].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));

/** Licence deeds on creativecommons.org (the human-readable summary of each licence). */
export const LICENCE_URL: Record<ExerciseLicence, string> = {
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
};

/** "CC-BY-SA-4.0" → "CC BY-SA 4.0", as Creative Commons writes it. */
export const licenceName = (l: ExerciseLicence) =>
  l === 'CC0-1.0' ? 'CC0 1.0' : l.replace(/^CC-(.+)-(\d\.\d)$/, 'CC $1 $2');

export const EXERCISES_HASH = '#/uebungen';
export const SOURCES_HASH = '#/uebungen/quellen';
export const exerciseHash = (id: string) => `${EXERCISES_HASH}/${encodeURIComponent(id)}`;

/** The exercise id in a detail hash ("#/uebungen/plank"), or undefined. */
export function exerciseIdFromHash(hash: string): string | undefined {
  if (!hash.startsWith(`${EXERCISES_HASH}/`) || hash === SOURCES_HASH) return undefined;
  try {
    return decodeURIComponent(hash.slice(EXERCISES_HASH.length + 1)) || undefined;
  } catch {
    return undefined;
  }
}

/** A confirmation that survives one navigation (e.g. "removed" after deleting on the detail page). */
let flash = '';
export const setFlash = (text: string) => (flash = text);
export function takeFlash(): string {
  const text = flash;
  flash = '';
  return text;
}
