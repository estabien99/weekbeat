import { describe, expect, it } from 'vitest';
import { EXERCISE_LICENCES } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import {
  LICENCE_URL,
  exerciseHash,
  exerciseIdFromHash,
  licenceName,
  setFlash,
  sortByName,
  takeFlash,
} from './exerciseLibrary.ts';

describe('exercise UI helpers', () => {
  it('writes licence names as Creative Commons does and links every licence', () => {
    expect(EXERCISE_LICENCES.map(licenceName)).toEqual(['CC BY-SA 4.0', 'CC BY-SA 3.0', 'CC BY 4.0', 'CC0 1.0']);
    for (const l of EXERCISE_LICENCES) expect(LICENCE_URL[l]).toMatch(/^https:\/\/creativecommons\.org\//);
  });

  it('reads the exercise id back from its hash and keeps the sources page apart', () => {
    for (const e of exerciseLibrary) expect(exerciseIdFromHash(exerciseHash(e.id))).toBe(e.id);
    expect(exerciseIdFromHash(exerciseHash('own-a b'))).toBe('own-a b');
    expect(exerciseIdFromHash('#/uebungen/quellen')).toBeUndefined();
    expect(exerciseIdFromHash('#/uebungen')).toBeUndefined();
    expect(exerciseIdFromHash('#/uebungen/')).toBeUndefined();
    expect(exerciseIdFromHash('#/uebungen/%E0%A4%A')).toBeUndefined();
    expect(exerciseIdFromHash('#/orte')).toBeUndefined();
  });

  it('sorts by name in the UI language', () => {
    const de = sortByName(exerciseLibrary, 'de').map((e) => e.name.de);
    expect(de).toEqual([...de].sort((a, b) => a.localeCompare(b, 'de')));
    expect(sortByName(exerciseLibrary, 'en')).toHaveLength(exerciseLibrary.length);
  });

  it('shows a flash message once', () => {
    setFlash('removed');
    expect(takeFlash()).toBe('removed');
    expect(takeFlash()).toBe('');
  });
});
