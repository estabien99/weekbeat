import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { addProfile, createHousehold, setGameMode } from '../core/index.ts';
import { db } from './db.ts';
import { humourOf } from './humour.ts';
import { choosePlain, isPlain, withHousehold } from './plain.ts';

const person = (name: string) =>
  ({ name, lang: 'de', level: 'beginner', goal: { kind: 'sessions', target: 3 } }) as Parameters<typeof addProfile>[1];

describe('plain mode (#230)', () => {
  afterEach(async () => {
    await Promise.all([db.households.clear(), db.profiles.clear(), db.availability.clear()]);
  });
  const shown = async () => {
    const mode = (await db.households.toCollection().first())?.gameMode;
    return {
      mode,
      people: withHousehold(
        await db.profiles.toArray().then((p) => p.sort((a, b) => a.name.localeCompare(b.name))),
        mode,
      ),
    };
  };

  it('is a choice of one person and keeps the tone they chose', async () => {
    const { profile: a } = await createHousehold(db, 'H', person('A'));
    await addProfile(db, person('B'));
    const before = await shown();
    await choosePlain(db, a.id, true, before.people, before.mode);
    const { people } = await shown();
    expect(people.map(isPlain)).toEqual([true, false]);
    expect(people.map(humourOf)).toEqual(['light', 'light']);
    expect(humourOf({ ...people[0]!, humour: 'cheeky' })).toBe('cheeky');
  });

  it('keeps the others plain when one person leaves a household that had the game off', async () => {
    const { profile: a } = await createHousehold(db, 'H', person('A'));
    await addProfile(db, person('B'));
    await setGameMode(db, 'off');
    const off = await shown();
    expect(off.people.map(isPlain)).toEqual([true, true]);
    await choosePlain(db, a.id, false, off.people, off.mode);
    const now = await shown();
    expect(now.mode).toBe('solo');
    expect(now.people.map(isPlain)).toEqual([false, true]);
  });
});
