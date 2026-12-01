import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import {
  activeBlockOf,
  activePathOf,
  addPracticeSet,
  blockActive,
  blockLastDay,
  endBlock,
  enrollPath,
  leavePath,
  removePracticeSet,
  saveRetest,
  startBlock,
} from './practice.ts';
import { createHousehold } from './repo.ts';
import type { PracticeBlock } from './types.ts';

let db: WeekbeatDB;
let profileId: string;
beforeEach(async () => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
  const { profile } = await createHousehold(db, 'H', {
    name: 'A',
    lang: 'de',
    level: 'beginner',
    goal: { kind: 'sessions', target: 3 },
  });
  profileId = profile.id;
});
afterEach(async () => {
  await db.delete();
});

const block = (over: Partial<Omit<PracticeBlock, 'id'>> = {}) => ({
  profileId,
  exerciseId: 'push-up',
  startOn: '2026-12-01',
  weeks: 2,
  weekdays: [5, 1, 3, 1] as PracticeBlock['weekdays'],
  setsPerDay: 3,
  test: { on: '2026-12-01', reps: 8 },
  ...over,
});

describe('Übungsblöcke', () => {
  it('starts a block with sorted, unique days and ends it on its last day', async () => {
    const id = await startBlock(db, block());
    const saved = await db.practiceBlocks.get(id);
    expect(saved?.weekdays).toEqual([1, 3, 5]);
    expect(blockLastDay(saved!)).toBe('2026-12-14');
    expect(blockActive(saved!, '2026-12-14')).toBe(true);
    expect(blockActive(saved!, '2026-12-15')).toBe(false);
    expect(blockActive(saved!, '2026-11-30')).toBe(false);
  });

  it('checks length, days, sets and tests', async () => {
    await expect(startBlock(db, block({ weeks: 1 }))).rejects.toThrow(/2–4 weeks/);
    await expect(startBlock(db, block({ weeks: 5 }))).rejects.toThrow(/2–4 weeks/);
    await expect(startBlock(db, block({ weekdays: [] }))).rejects.toThrow(/at least one day/);
    await expect(startBlock(db, block({ setsPerDay: 0 }))).rejects.toThrow(/Sets per day/);
    await expect(startBlock(db, block({ test: { on: '2026-12-01', reps: 1.5 } }))).rejects.toThrow(/whole/);
    await expect(startBlock(db, block({ profileId: 'nobody' }))).rejects.toThrow(/Unknown profile/);
  });

  it('runs one block at a time', async () => {
    await startBlock(db, block());
    await expect(startBlock(db, block({ startOn: '2026-12-05' }))).rejects.toThrow(/Another block/);
    expect(await startBlock(db, block({ startOn: '2026-12-15' }))).toBeTruthy();
  });

  it('allows no block or set while the plan rests', async () => {
    await db.profiles.update(profileId, { health: { checkedOn: '2026-11-30', flagged: true } });
    await expect(startBlock(db, block())).rejects.toThrow(/plan rests/);

    await db.profiles.update(profileId, { health: { checkedOn: '2026-11-30', flagged: false } });
    const id = await startBlock(db, block());
    await db.profiles.update(profileId, { pausedUntil: '2026-12-03' });
    await expect(addPracticeSet(db, { blockId: id, at: '2026-12-02T08:00', source: 'tap' })).rejects.toThrow(
      /plan rests/,
    );
  });

  it('adds and removes sets only while the block runs', async () => {
    const id = await startBlock(db, block());
    const setId = await addPracticeSet(db, { blockId: id, at: '2026-12-02T08:00', source: 'tap' });
    expect(await db.practiceSets.get(setId)).toMatchObject({ blockId: id, profileId, source: 'tap' });
    await expect(addPracticeSet(db, { blockId: id, at: '2026-12-02T09:00', reps: 0, source: 'tap' })).rejects.toThrow(
      /positive/,
    );
    await expect(addPracticeSet(db, { blockId: id, at: '2026-12-20T08:00', source: 'tap' })).rejects.toThrow(
      /not running/,
    );
    await removePracticeSet(db, setId);
    expect(await db.practiceSets.count()).toBe(0);
  });

  it('closes a block with the retest or an early end', async () => {
    const id = await startBlock(db, block());
    await expect(saveRetest(db, id, { on: '2026-11-01', reps: 10 })).rejects.toThrow(/before the start/);
    await saveRetest(db, id, { on: '2026-12-14', reps: 11 });
    expect(await activeBlockOf(db, profileId, '2026-12-10')).toBeUndefined();

    const second = await startBlock(db, block({ startOn: '2026-12-15' }));
    await endBlock(db, second, '2026-12-17');
    expect(await activeBlockOf(db, profileId, '2026-12-16')).toMatchObject({ id: second });
    expect(await activeBlockOf(db, profileId, '2026-12-17')).toBeUndefined();
    await expect(addPracticeSet(db, { blockId: second, at: '2026-12-17T08:00', source: 'tap' })).rejects.toThrow(
      /not running/,
    );
  });

  it('goes through export and import', async () => {
    const id = await startBlock(db, block());
    await addPracticeSet(db, { blockId: id, at: '2026-12-02T08:00', reps: 5, source: 'tap' });
    await enrollPath(db, profileId, 'strength-basics', '2026-12-01');
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    expect(await db.practiceBlocks.count()).toBe(1);
    expect(await db.practiceSets.count()).toBe(1);
    expect(await db.pathEnrollments.count()).toBe(1);
  });
});

describe('paths', () => {
  it('walks one path at a time', async () => {
    const first = await enrollPath(db, profileId, 'strength-basics', '2026-12-01');
    expect(await enrollPath(db, profileId, 'strength-basics', '2026-12-03')).toBe(first);
    const second = await enrollPath(db, profileId, 'mtb-balance', '2026-12-08');
    expect(await db.pathEnrollments.get(first)).toMatchObject({ endedOn: '2026-12-07' });
    expect(await activePathOf(db, profileId)).toMatchObject({ id: second, pathId: 'mtb-balance' });
    await leavePath(db, second, '2026-12-10');
    expect(await activePathOf(db, profileId)).toBeUndefined();
    await expect(enrollPath(db, 'nobody', 'x', '2026-12-01')).rejects.toThrow(/Unknown profile/);
    await expect(enrollPath(db, profileId, '', '2026-12-01')).rejects.toThrow(/Choose a path/);
  });
});
