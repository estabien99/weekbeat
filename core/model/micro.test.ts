import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { addLog } from './merge.ts';
import { addMicroSet, logMicro } from './micro.ts';
import { createHousehold } from './repo.ts';
import { validateRows } from './validate.ts';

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

describe('logMicro', () => {
  it('logs a micro session with the routine’s activity', async () => {
    const id = await logMicro(db, { profileId, routineId: 'stairs', at: '2026-12-01T10:00', minutes: 2 });
    expect(await db.loggedActivities.get(id)).toMatchObject({
      activityTypeId: 'stair-climbing',
      durationMin: 2,
      micro: true,
      source: 'manual',
    });
  });

  it('keeps micro sessions within 2–10 minutes and to known routines', async () => {
    const at = '2026-12-01T10:00';
    await expect(logMicro(db, { profileId, routineId: 'stairs', at, minutes: 1 })).rejects.toThrow();
    await expect(logMicro(db, { profileId, routineId: 'stairs', at, minutes: 11 })).rejects.toThrow();
    await expect(logMicro(db, { profileId, routineId: 'run', at, minutes: 5 })).rejects.toThrow();
  });

  it('logs nothing while the plan rests', async () => {
    await db.profiles.update(profileId, { pausedUntil: '2026-12-05' });
    await expect(
      logMicro(db, { profileId, routineId: 'brisk-walk', at: '2026-12-01T10:00', minutes: 5 }),
    ).rejects.toThrow(/rests/);
  });

  it('is never merged into a session logged at the same time', async () => {
    const micro = await logMicro(db, { profileId, routineId: 'brisk-walk', at: '2026-12-01T10:00', minutes: 5 });
    await db.transaction('rw', db.loggedActivities, () =>
      addLog(db, {
        id: 'run',
        profileId,
        activityTypeId: 'jogging',
        start: '2026-12-01T09:50',
        durationMin: 30,
        source: 'manual',
      }),
    );
    expect((await db.loggedActivities.get(micro))?.mergedIntoId).toBeUndefined();
    expect((await db.loggedActivities.get('run'))?.mergedIntoId).toBeUndefined();
  });
});

describe('addMicroSet', () => {
  it('saves micro sets and tests outside a block, and they survive export and import', async () => {
    await addMicroSet(db, {
      profileId,
      exerciseId: 'push-up',
      at: '2026-12-01T10:00',
      reps: 10,
      test: true,
      source: 'tap',
    });
    await addMicroSet(db, { profileId, exerciseId: 'push-up', at: '2026-12-01T11:00', source: 'tap' });
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    const sets = await db.practiceSets.toArray();
    expect(sets).toHaveLength(2);
    expect(sets.find((s) => s.test)).toMatchObject({ exerciseId: 'push-up', reps: 10 });
    expect(sets.every((s) => s.blockId === undefined)).toBe(true);
  });

  it('needs reps for a test and refuses sets while the plan rests', async () => {
    const at = '2026-12-01T10:00';
    await expect(
      addMicroSet(db, { profileId, exerciseId: 'push-up', at, test: true, source: 'tap' }),
    ).rejects.toThrow();
    await db.profiles.update(profileId, { health: { checkedOn: '2026-11-30', flagged: true } });
    await expect(addMicroSet(db, { profileId, exerciseId: 'push-up', at, source: 'tap' })).rejects.toThrow(/rests/);
  });
});

describe('practiceSets validation', () => {
  const base = { id: 's', profileId: 'p', at: '2026-12-01T10:00', source: 'tap' };
  it('accepts a block set or a micro set, never both or neither', () => {
    expect(validateRows('practiceSets', [{ ...base, blockId: 'b' }])).toBeNull();
    expect(validateRows('practiceSets', [{ ...base, exerciseId: 'push-up' }])).toBeNull();
    expect(validateRows('practiceSets', [{ ...base, blockId: 'b', exerciseId: 'push-up' }])).not.toBeNull();
    expect(validateRows('practiceSets', [base])).not.toBeNull();
  });

  it('accepts a test only on a micro set with reps', () => {
    expect(validateRows('practiceSets', [{ ...base, exerciseId: 'x', reps: 5, test: true }])).toBeNull();
    expect(validateRows('practiceSets', [{ ...base, exerciseId: 'x', test: true }])).not.toBeNull();
    expect(validateRows('practiceSets', [{ ...base, blockId: 'b', reps: 5, test: true }])).not.toBeNull();
    expect(validateRows('practiceSets', [{ ...base, exerciseId: 'x', reps: 5, test: false }])).not.toBeNull();
  });
});
