import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { addProfile, createHousehold, setGameMode, setGoals, setStyle, type WeeklyGoal } from '../core/index.ts';
import { db } from './db.ts';
import { MODES, modeOf, saveMode } from './mode.ts';

const MON = '2026-11-16';
const person = (name: string) =>
  ({ name, lang: 'de', level: 'beginner', goal: { kind: 'sessions', target: 3 } }) as Parameters<typeof addProfile>[1];
const several: WeeklyGoal[] = [
  { kind: 'sessions', target: 2, activityTypeIds: ['mtb'] },
  { kind: 'sessions', target: 1, activityTypeIds: ['yoga'] },
];

describe('one choice of three modes (#358)', () => {
  afterEach(async () => {
    await Promise.all([db.households.clear(), db.profiles.clear(), db.availability.clear()]);
  });
  const start = async () => (await createHousehold(db, 'H', person('A'))).profile.id;
  const now = async (id: string) => (await db.profiles.get(id))!;

  it('reads back what was chosen, from any mode to any other', async () => {
    const id = await start();
    for (const from of MODES)
      for (const to of MODES) {
        await saveMode(db, id, from, MON);
        await saveMode(db, id, to, MON);
        expect(modeOf(await now(id))).toBe(to);
      }
  });

  it('parks several goals outside "by hand" and brings them back', async () => {
    const id = await start();
    await saveMode(db, id, 'hand', MON);
    await setGoals(db, id, several, MON);
    for (const mode of ['simple', 'smart'] as const) {
      await saveMode(db, id, mode, MON);
      expect((await now(id)).goals).toEqual([{ kind: 'sessions', target: 3 }]);
      await saveMode(db, id, 'hand', MON);
      expect((await now(id)).goals).toEqual(several);
    }
  });

  it('keeps a story in smart and knows people from before the choice', async () => {
    const id = await start();
    await setStyle(db, id, 'adventure', MON);
    await saveMode(db, id, 'smart', MON);
    expect((await now(id)).style).toBe('adventure');
    const p = { ...(await now(id)), style: undefined };
    expect(modeOf(p)).toBe('smart');
    expect(modeOf({ ...p, goals: several })).toBe('hand');
  });

  it('changes one person only, also where the household had the game off', async () => {
    const id = await start();
    const other = await addProfile(db, person('B'));
    await setGameMode(db, 'off');
    await saveMode(db, id, 'smart', MON);
    expect(modeOf(await now(id))).toBe('smart');
    expect(modeOf(await now(other.id))).toBe('simple');
  });
});
