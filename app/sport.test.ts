import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createHousehold, type ActivityMix, type Profile } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import type { Pad } from './mixer.ts';
import { amountOf, ownSports, playsSport, plugSport, restSport, setAmount } from './sport.ts';

let id: string;
const me = async () => (await db.profiles.get(id)) as Profile;
const sport = (activityId: string) => activityCatalogue.find((a) => a.id === activityId)!;
const pad = (...activityIds: string[]): Pad => ({
  id: 'sport:x',
  row: 'does',
  kind: 'sport',
  done: 0,
  planned: 0,
  activityIds,
});
const start = (hobbies: string[], activityMix?: ActivityMix[]) =>
  db.profiles.update(id, { hobbies, activityMix, ridesInDark: true });

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const goal = { kind: 'sessions' as const, target: 3 };
  id = (await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'beginner', goal })).profile.id;
});

describe('sports in the crate (#282)', () => {
  it('plugs in a sport with an amount and leaves everything else as it was', async () => {
    await start(['mtb'], [{ activityTypeId: 'mtb', amount: 'less' }]);
    const goals = (await me()).goals;
    expect(await plugSport(sport('yoga'), 'more', await me())).toBe('sport:yoga');
    expect(await plugSport(sport('weight-training'), 'normal', await me())).toBe('sport:strength');
    const p = await me();
    expect(p.hobbies).toEqual(['mtb', 'weight-training', 'yoga']);
    expect(['mtb', 'yoga', 'weight-training'].map((a) => amountOf(p, a))).toEqual(['less', 'more', 'normal']);
    expect([p.goals, p.ridesInDark]).toEqual([goals, true]);
    expect(await db.plannedSessions.count()).toBe(0);
  });

  it('wakes what rested, and changes the amount later', async () => {
    await start(['yoga'], [{ activityTypeId: 'yoga', amount: 'off' }]);
    expect(playsSport(await me(), 'yoga')).toBe(false);
    await plugSport(sport('yoga'), 'normal', await me());
    expect(playsSport(await me(), 'yoga')).toBe(true);
    await setAmount(await me(), 'yoga', 'less');
    expect(amountOf(await me(), 'yoga')).toBe('less');
  });

  it('lets a sport rest and brings it back with its amount', async () => {
    await start(['mtb', 'yoga'], [{ activityTypeId: 'yoga', amount: 'more' }]);
    const undo = await restSport(pad('yoga'), await me())!();
    expect(ownSports(pad('yoga', 'mtb'), await me()).map((a) => a.id)).toEqual(['mtb']);
    expect((await me()).hobbies).toContain('yoga');
    await undo();
    expect(amountOf(await me(), 'yoga')).toBe('more');
  });

  it('keeps what a goal is about, and what the person never picked', async () => {
    await start(['mtb', 'yoga']);
    await db.profiles.update(id, { goals: [{ kind: 'sessions', target: 1, activityTypeIds: ['mtb'] }] });
    expect(restSport(pad('mtb'), await me())).toBeUndefined();
    expect(restSport(pad('jogging'), await me())).toBeUndefined();
    expect(restSport(pad('yoga'), await me())).toBeDefined();
  });
});
