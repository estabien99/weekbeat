import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EXPORT_VERSION, exportAll, importAll, parseExportFile, WeekbeatDB } from './db.ts';
import {
  PACK_FORMAT,
  PACK_MAX_ENTRIES,
  PackError,
  allExercises,
  deleteCustomExercise,
  importExercisePack,
  newOwnExercise,
  parseExercisePack,
  saveOwnExercise,
} from './exercises.ts';
import type { Exercise } from './types.ts';

const now = new Date('2026-11-29T10:00:00Z');
const library = new Set(['plank', 'push-up']);

const packEntry = (over: Partial<Exercise> = {}): Exercise => ({
  id: 'band-row',
  name: { de: 'Rudern mit Band', en: 'Band row' },
  steps: { de: ['Band fassen.', 'Ziehen.'], en: ['Hold the band.', 'Pull.'] },
  category: 'strength',
  primary: ['upperBack'],
  secondary: ['arms'],
  equipment: ['band'],
  source: {
    kind: 'pack',
    pack: 'Bänder',
    url: 'https://example.org/band-row',
    licence: 'CC-BY-SA-4.0',
    authors: ['A. Author'],
    changes: 'verbatim',
    retrieved: '2026-11-29',
  },
  lastReviewed: '2026-11-29',
  ...over,
});
const pack = (exercises: unknown[], over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: PACK_FORMAT, version: 1, name: 'Bänder', exercises, ...over });

const reason = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof PackError ? `${e.reason}: ${e.message}` : String(e);
  }
  return 'no error';
};

let db: WeekbeatDB;
beforeEach(() => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('own exercises', () => {
  it('builds an own exercise in the person’s words, in both language fields', () => {
    const e = newOwnExercise(
      {
        name: ' Klimmzug am Baum ',
        category: 'strength',
        primary: ['upperBack', 'upperBack'],
        secondary: ['arms', 'upperBack'],
        equipment: [],
        steps: [' Ast greifen ', ''],
        note: ' wie im Coach ',
      },
      now,
      'p1',
    );
    expect(e.id).toMatch(/^own-/);
    expect(e.name).toEqual({ de: 'Klimmzug am Baum', en: 'Klimmzug am Baum' });
    expect(e.steps).toEqual({ de: ['Ast greifen'], en: ['Ast greifen'] });
    expect(e.primary).toEqual(['upperBack']);
    expect(e.secondary).toEqual(['arms']);
    expect(e.equipment).toEqual(['none']);
    expect(e.note).toBe('wie im Coach');
    expect(e.source).toEqual({ kind: 'own', createdAt: now.toISOString(), createdBy: 'p1' });
  });

  it('saves, lists after the library and deletes', async () => {
    const e = newOwnExercise(
      { name: 'Wand-Liegestütz', category: 'strength', primary: ['chest'], equipment: ['wall'] },
      now,
    );
    expect(await saveOwnExercise(db, e)).toBeNull();
    const custom = await db.customExercises.toArray();
    expect(allExercises([packEntry({ id: 'plank' })], custom).map((x) => x.id)).toEqual(['plank', e.id]);
    await deleteCustomExercise(db, e.id);
    expect(await db.customExercises.count()).toBe(0);
  });

  it('rejects invalid own exercises and anything that is not own', async () => {
    const empty = newOwnExercise({ name: '  ', category: 'core', primary: [], equipment: ['none'] }, now);
    expect(await saveOwnExercise(db, empty)).toMatch(/name\.de/);
    expect(await saveOwnExercise(db, packEntry())).toBe('not an own exercise');
    expect(await db.customExercises.count()).toBe(0);
  });

  it('a stored row never replaces a library entry', () => {
    const lib = [packEntry({ id: 'plank' })];
    expect(allExercises(lib, [packEntry({ id: 'plank', name: { de: 'x', en: 'x' } })])).toEqual(lib);
  });
});

describe('exercise packs', () => {
  it('imports a valid pack and updates it on re-import', async () => {
    const p = parseExercisePack(pack([packEntry(), packEntry({ id: 'band-press', easierId: 'push-up' })]), library);
    expect(await importExercisePack(db, p)).toBe(2);
    await importExercisePack(db, parseExercisePack(pack([packEntry({ secondary: [] })]), library));
    expect(await db.customExercises.count()).toBe(2);
    expect((await db.customExercises.get('band-row'))?.secondary).toEqual([]);
  });

  it.each([
    ['not json', '{', 'not-json'],
    ['other format', JSON.stringify({ format: 'x', version: 1, name: 'a', exercises: [] }), 'not-pack'],
    ['newer version', pack([packEntry()], { version: 2 }), 'too-new'],
    ['no name', pack([packEntry()], { name: ' ' }), 'not-pack'],
    ['extra field', pack([packEntry()], { extra: 1 }), 'not-pack'],
    ['empty', pack([]), 'bad-entry'],
    [
      'no authors',
      pack([packEntry({ source: { ...(packEntry().source as object), authors: [] } as never })]),
      'bad-entry',
    ],
    [
      'unknown licence',
      pack([packEntry({ source: { ...(packEntry().source as object), licence: 'CC-BY-NC' } as never })]),
      'bad-entry',
    ],
    ['own entry', pack([packEntry({ source: { kind: 'own', createdAt: now.toISOString() } })]), 'bad-entry'],
    [
      'http link',
      pack([packEntry({ source: { ...(packEntry().source as object), url: 'http://x.org' } as never })]),
      'bad-entry',
    ],
    [
      'Freeletics link',
      pack([
        packEntry({ source: { ...(packEntry().source as object), url: 'https://www.freeletics.com/x' } as never }),
      ]),
      'bad-entry',
    ],
    ['unknown muscle', pack([packEntry({ primary: ['neck' as never] })]), 'bad-entry'],
    ['library id', pack([packEntry({ id: 'plank' })]), 'bad-entry'],
    ['own id', pack([packEntry({ id: 'own-1' })]), 'bad-entry'],
    ['duplicate id', pack([packEntry(), packEntry()]), 'bad-entry'],
    ['unknown variant', pack([packEntry({ harderId: 'nope' })]), 'bad-entry'],
    ['unknown variantOf', pack([packEntry({ variantOf: 'nope' })]), 'bad-entry'],
    ['unknown field', pack([{ ...packEntry(), dose: '30 s' }]), 'bad-entry'],
  ])('rejects %s', (_name, text, why) => {
    expect(reason(() => parseExercisePack(text, library))).toMatch(new RegExp(`^${why}:`));
  });

  it('rejects packs over the size limit', () => {
    const many = Array.from({ length: PACK_MAX_ENTRIES + 1 }, (_, i) => packEntry({ id: `e${i}` }));
    expect(reason(() => parseExercisePack(pack(many), library))).toMatch(/^bad-entry:/);
  });
});

describe('export and import', () => {
  it('round-trips own and pack exercises', async () => {
    const own = newOwnExercise(
      { name: 'Hüftkreisen', category: 'mobility', primary: ['hips'], equipment: ['none'] },
      now,
    );
    await saveOwnExercise(db, own);
    await importExercisePack(db, parseExercisePack(pack([packEntry()]), library));
    const file = parseExportFile(JSON.stringify(await exportAll(db)));
    expect(file.version).toBe(EXPORT_VERSION);
    const other = new WeekbeatDB(`test-${crypto.randomUUID()}`);
    try {
      await importAll(other, file);
      expect((await other.customExercises.toArray()).map((e) => e.id).sort()).toEqual(['band-row', own.id].sort());
    } finally {
      await other.delete();
    }
  });

  it('still imports version 1 files (no exercises) and clears stored exercises', async () => {
    await saveOwnExercise(db, newOwnExercise({ name: 'x', category: 'core', primary: [], equipment: ['none'] }, now));
    await importAll(
      db,
      parseExportFile(JSON.stringify({ format: 'weekbeat-export', version: 1, exportedAt: '', tables: {} })),
    );
    expect(await db.customExercises.count()).toBe(0);
  });

  it('rejects an export whose exercise rows are invalid', () => {
    const bad = { format: 'weekbeat-export', version: 2, exportedAt: '', tables: { customExercises: [{ id: 'x' }] } };
    expect(() => parseExportFile(JSON.stringify(bad))).toThrow(/customExercises\[0\]/);
  });
});
