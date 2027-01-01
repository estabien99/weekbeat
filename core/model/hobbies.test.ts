import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { hobbiesChanged, hobbiesOfWeek } from './hobbies.ts';
import { addHobby, createHousehold, savePreferences } from './repo.ts';

describe('hobby history (#373)', () => {
  it('a past week keeps its hobbies, and the week of the change knows both', () => {
    const hobbyHistory = hobbiesChanged({ hobbies: ['mtb'] }, ['mtb', 'yoga'], '2026-11-25');
    expect(hobbyHistory).toEqual([{ week: '2026-11-23', before: ['mtb'] }]);
    const p = { hobbies: ['mtb', 'yoga'], hobbyHistory };
    expect(hobbiesOfWeek(p, '2026-11-16')).toEqual({ began: ['mtb'], ended: ['mtb'] });
    expect(hobbiesOfWeek(p, '2026-11-23')).toEqual({ began: ['mtb'], ended: p.hobbies });
    expect(hobbiesOfWeek(p, '2026-11-30')).toEqual({ began: p.hobbies, ended: p.hobbies });
  });

  it('keeps what a week started with once, and nothing when nothing changes', () => {
    const once = hobbiesChanged({ hobbies: ['mtb'] }, [], '2026-11-24');
    expect(hobbiesChanged({ hobbies: [], hobbyHistory: once }, ['yoga'], '2026-11-25')).toEqual(once);
    expect(hobbiesChanged({ hobbies: ['mtb', 'yoga'] }, ['yoga', 'mtb'], '2026-11-25')).toBeUndefined();
  });
});

describe('storing it', () => {
  const db = new WeekbeatDB('hobbies-test');
  afterEach(() => db.delete());

  it('is written with the hobbies and survives export and import', async () => {
    const goal = { kind: 'sessions', target: 3 } as const;
    const { profile } = await createHousehold(db, 'H', { name: 'A', lang: 'de', level: 'beginner', goal });
    const stored = async () => (await db.profiles.get(profile.id))!.hobbyHistory;
    await savePreferences(db, profile.id, { hobbies: ['mtb'], autoPlan: false }, '2026-11-18');
    await addHobby(db, profile.id, 'mtb', '2026-11-25');
    const first = { week: '2026-11-16', before: [] };
    expect(await stored()).toEqual([first]);
    await addHobby(db, profile.id, 'handbike', '2026-11-25');
    await importAll(db, await exportAll(db));
    expect(await stored()).toEqual([first, { week: '2026-11-23', before: ['mtb'] }]);
  });
});
