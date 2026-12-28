import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll, parseExportFile } from './db.ts';
import { THEMES, isLook, setLook, shownLook } from './look.ts';
import { createHousehold } from './repo.ts';
import { LOOKS, type Look } from './types.ts';

describe('looks', () => {
  it('gives every theme five colours, a dark and a high-contrast one among them', () => {
    for (const theme of THEMES) {
      expect(LOOKS[theme]).toHaveLength(5);
      expect(LOOKS[theme]).toContain('dark');
      expect(LOOKS[theme]).toContain('contrast');
    }
  });

  it('follows the device unless the person said not to', () => {
    const blue: Look = { theme: 'drum', colour: 'blue' };
    const colour = (look: Look, dark: boolean, contrast: boolean) => shownLook(look, { dark, contrast }).colour;
    expect(colour(blue, false, false)).toBe('blue');
    expect(colour(blue, true, false)).toBe('dark');
    expect(colour(blue, true, true)).toBe('contrast');
    expect(colour({ ...blue, fixed: true }, true, true)).toBe('blue');
    expect(colour({ ...blue, colour: 'dark' }, false, false)).toBe('dark');
    expect(colour({ ...blue, colour: 'contrast' }, true, false)).toBe('contrast');
  });

  it('is saved per person, survives export and import, and refuses what does not exist', async () => {
    const db = new WeekbeatDB('look');
    const person = { name: 'A', lang: 'de' as const, level: 'beginner' as const };
    const { profile } = await createHousehold(db, 'Wir', { ...person, goal: { kind: 'sessions', target: 2 } });
    await setLook(db, profile.id, { theme: 'mixtape', colour: 'sky', fixed: true });
    const file = JSON.stringify(await exportAll(db));
    await importAll(db, parseExportFile(file));
    expect((await db.profiles.get(profile.id))!.look).toEqual({ theme: 'mixtape', colour: 'sky', fixed: true });
    expect(() => parseExportFile(file.replace('"sky"', '"blue"'))).toThrow(/look/);
    expect(isLook({ theme: 'toString' as 'drum', colour: 'blue' })).toBe(false);
    await expect(setLook(db, profile.id, { theme: 'drum', colour: 'sky' })).rejects.toThrow(/look/i);
    await expect(setLook(db, 'nope', { theme: 'drum', colour: 'blue' })).rejects.toThrow(/Unknown/);
    await db.delete();
  });
});
