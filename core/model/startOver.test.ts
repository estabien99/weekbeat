import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB } from './db.ts';
import { HISTORY_TABLES, KEPT_TABLES, clearAll, clearHistory } from './startOver.ts';

let db: WeekbeatDB;
beforeEach(async () => {
  db = new WeekbeatDB('start-over');
  const health = { checkedOn: '2026-11-01', flagged: true };
  await db.profiles.bulkAdd([
    { id: 'a', hobbies: ['mtb'], health, adventures: [{}], remixes: [{}], patternAnswers: [{}] },
    { id: 'b', adventures: [{}] },
  ] as never[]);
  for (const name of [...HISTORY_TABLES, 'programmes', 'availability'] as const)
    await db.table(name).bulkAdd([
      { id: `${name}-a`, profileId: 'a' },
      { id: `${name}-b`, profileId: 'b' },
    ]);
  await db.connectors.add({ id: 'ical:a', profileId: 'a', enabledAt: '' });
});
afterEach(async () => {
  await db.delete();
});

describe('starting over', () => {
  it('decides for every table whether it is history', () => {
    expect([...HISTORY_TABLES, ...KEPT_TABLES].sort()).toEqual(db.tables.map((t) => t.name).sort());
  });

  it('deletes the history of one person and leaves the others alone', async () => {
    await clearHistory(db, 'a');
    for (const name of HISTORY_TABLES)
      expect(await db.table(name).toCollection().primaryKeys(), name).toEqual([`${name}-b`]);
    expect((await db.profiles.get('b'))?.adventures).toHaveLength(1);
  });

  it('keeps the settings, and a plan that rests after the self-check keeps resting', async () => {
    await clearHistory(db, 'a');
    expect(await db.profiles.get('a')).toEqual({
      id: 'a',
      hobbies: ['mtb'],
      health: { checkedOn: '2026-11-01', flagged: true },
    });
    expect(await db.programmes.count()).toBe(2);
    expect(await db.availability.count()).toBe(2);
    expect(await db.connectors.count()).toBe(1);
  });

  it('empties every table', async () => {
    await clearAll(db);
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0);
  });
});
