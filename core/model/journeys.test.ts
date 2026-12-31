import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import {
  planSnacks,
  plugInJourney,
  moveSnack,
  removeSnack,
  restJourneys,
  setMark,
  setStepKnown,
  startJourney,
  takeBranch,
  wakeJourneys,
  removeStepPicture,
  setStepPicture,
} from './journeys.ts';
import { addMicroSet } from './micro.ts';
import { toIsoDate } from '../week.ts';
import { enrollPath } from './practice.ts';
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

describe('plugging in and out (#230)', () => {
  const resting = async () =>
    Object.fromEntries((await db.journeyRuns.toArray()).map((r) => [r.journeyId, !!r.resting]));

  it('keeps one journey on the mixer; the others rest with everything they had', async () => {
    const plank = await plugInJourney(db, profileId, 'plank', '2026-12-23', 'strength-basics');
    await setStepKnown(db, plank, 'knee-plank', true);
    await plugInJourney(db, profileId, 'bridge', '2026-12-24');
    expect(await resting()).toEqual({ plank: true, bridge: false });
    expect(await plugInJourney(db, profileId, 'plank', '2027-01-10')).toBe(plank);
    expect(await resting()).toEqual({ plank: false, bridge: true });
    expect(await db.journeyRuns.get(plank)).toEqual({
      id: plank,
      profileId,
      journeyId: 'plank',
      startedOn: '2026-12-23',
      knownStepIds: ['knee-plank'],
    });
  });

  it('takes everything off and back on again', async () => {
    await startJourney(db, profileId, 'plank', '2026-12-23');
    await startJourney(db, profileId, 'bridge', '2026-12-24');
    const ids = await restJourneys(db, profileId);
    expect(await resting()).toEqual({ plank: true, bridge: true });
    expect(await restJourneys(db, profileId)).toEqual([]);
    await wakeJourneys(db, ids);
    expect(await resting()).toEqual({ plank: false, bridge: false });
  });

  it('keeps what rests in a backup', async () => {
    await startJourney(db, profileId, 'plank', '2026-12-23');
    await restJourneys(db, profileId);
    const file = await exportAll(db);
    await importAll(db, file);
    expect(await resting()).toEqual({ plank: true });
    expect(validateRows('journeyRuns', await db.journeyRuns.toArray())).toBeNull();
  });
});

describe('how much of a skill in one go (#372)', () => {
  it('sets a whole number, takes it off again, and comes through a backup', async () => {
    await startJourney(db, profileId, 'pull-up', '2026-12-23');
    await setMark(db, profileId, 'pull-up', 5);
    await importAll(db, await exportAll(db));
    expect(await db.journeyRuns.toArray()).toMatchObject([{ journeyId: 'pull-up', mark: 5 }]);
    await setMark(db, profileId, 'pull-up', undefined);
    expect((await db.journeyRuns.toArray())[0]).not.toHaveProperty('mark');
    for (const wrong of [0, 2.5, 10_000])
      await expect(setMark(db, profileId, 'pull-up', wrong)).rejects.toThrow(/whole number/);
    await expect(setMark(db, profileId, 'plank', 5)).rejects.toThrow('Unknown journey');
  });
});

describe('startJourney', () => {
  it('starts once per person and journey and keeps the first start', async () => {
    const id = await startJourney(db, profileId, 'plank', '2026-12-23');
    expect(await startJourney(db, profileId, 'plank', '2027-01-10')).toBe(id);
    expect(await db.journeyRuns.toArray()).toEqual([{ id, profileId, journeyId: 'plank', startedOn: '2026-12-23' }]);
    await startJourney(db, profileId, 'handstand', '2026-12-24');
    expect(await db.journeyRuns.count()).toBe(2);
  });

  it('refuses unknown people, no journey and a wrong date', async () => {
    await expect(startJourney(db, 'nobody', 'plank', '2026-12-23')).rejects.toThrow();
    await expect(startJourney(db, profileId, '', '2026-12-23')).rejects.toThrow();
    await expect(startJourney(db, profileId, 'plank', 'today')).rejects.toThrow();
  });
});

describe('setStepKnown', () => {
  it('marks a step once and takes it back', async () => {
    const id = await startJourney(db, profileId, 'plank', '2026-12-23');
    await setStepKnown(db, id, 'plank', true);
    await setStepKnown(db, id, 'plank', true);
    await setStepKnown(db, id, 'side-plank', true);
    expect((await db.journeyRuns.get(id))!.knownStepIds).toEqual(['plank', 'side-plank']);
    await setStepKnown(db, id, 'plank', false);
    expect((await db.journeyRuns.get(id))!.knownStepIds).toEqual(['side-plank']);
    await expect(setStepKnown(db, 'none', 'plank', true)).rejects.toThrow();
  });
});

describe('planSnacks', () => {
  const snack = (on: string, exerciseId = 'plank') => ({ on, exerciseId, journeyId: 'plank' });

  it('puts snacks on days, one per exercise and day, and takes them off again', async () => {
    await planSnacks(db, profileId, [snack('2026-12-24'), snack('2026-12-26'), snack('2026-12-24')]);
    await planSnacks(db, profileId, [snack('2026-12-26'), snack('2026-12-26', 'side-plank')]);
    const all = await db.plannedSnacks.toArray();
    expect(all.map((s) => `${s.on} ${s.exerciseId}`).sort()).toEqual([
      '2026-12-24 plank',
      '2026-12-26 plank',
      '2026-12-26 side-plank',
    ]);
    await removeSnack(db, all[0]!.id);
    expect(await db.plannedSnacks.count()).toBe(2);
  });

  it('moves one to another day with all it carries, and keeps one a day (#332)', async () => {
    await planSnacks(db, profileId, [{ ...snack('2026-12-24'), part: 'noon' }, snack('2026-12-26')]);
    const on = async (day: string) => (await db.plannedSnacks.toArray()).filter((s) => s.on === day);
    await moveSnack(db, (await on('2026-12-24'))[0]!.id, '2026-12-25');
    expect(await on('2026-12-24')).toEqual([]);
    expect(await on('2026-12-25')).toMatchObject([{ exerciseId: 'plank', journeyId: 'plank', part: 'noon' }]);
    await moveSnack(db, (await on('2026-12-25'))[0]!.id, '2026-12-26');
    expect(await db.plannedSnacks.count()).toBe(1);
    const [left] = await on('2026-12-26');
    await expect(moveSnack(db, left!.id, 'tomorrow')).rejects.toThrow();
    await expect(moveSnack(db, 'none', '2026-12-27')).rejects.toThrow();
    await db.profiles.update(profileId, { pausedUntil: '2026-12-31' });
    await expect(moveSnack(db, left!.id, '2026-12-28')).rejects.toThrow();
    expect(await on('2026-12-26')).toHaveLength(1);
  });

  it('puts short breaks on days too, with a part of the day (#288)', async () => {
    const walk = { on: '2026-12-24', routineId: 'brisk-walk', part: 'noon' as const };
    await planSnacks(db, profileId, [walk, walk, { ...snack('2026-12-24'), part: 'evening' }]);
    const all = await db.plannedSnacks.toArray();
    expect(all.map((s) => [s.routineId ?? s.exerciseId, s.part]).sort()).toEqual([
      ['brisk-walk', 'noon'],
      ['plank', 'evening'],
    ]);
    expect(validateRows('plannedSnacks', all)).toBeNull();
    await expect(planSnacks(db, profileId, [{ on: '2026-12-25', routineId: 'nap' }])).rejects.toMatchObject({
      field: 'routine',
    });
    const [one] = all;
    expect(validateRows('plannedSnacks', [{ ...one, exerciseId: undefined, routineId: undefined }])).not.toBeNull();
    expect(validateRows('plannedSnacks', [{ ...one, exerciseId: 'plank', routineId: 'stairs' }])).not.toBeNull();
    expect(validateRows('plannedSnacks', [{ ...one, part: 'night' }])).toMatch(/part/);
  });

  it('plans nothing at all when one day is not possible', async () => {
    await db.profiles.update(profileId, { pausedUntil: '2026-12-25' });
    await expect(planSnacks(db, profileId, [snack('2026-12-27'), snack('2026-12-24')])).rejects.toThrow(/rests/);
    await expect(planSnacks(db, profileId, [snack('2026-12-27'), snack('soon')])).rejects.toThrow();
    await expect(planSnacks(db, profileId, [snack('2026-12-27', '')])).rejects.toThrow();
    await expect(planSnacks(db, 'nobody', [snack('2026-12-27')])).rejects.toThrow();
    expect(await db.plannedSnacks.count()).toBe(0);
  });

  it('is never a session', async () => {
    await planSnacks(db, profileId, [snack('2026-12-24')]);
    expect(await db.plannedSessions.count()).toBe(0);
  });
});

describe('holds', () => {
  const at = '2026-12-23T10:00';
  const hold = { exerciseId: 'plank', at, source: 'tap' };

  it('saves a hold with its seconds, as a set or a test', async () => {
    const id = await addMicroSet(db, { ...hold, profileId, seconds: 42, test: true });
    expect(await db.practiceSets.get(id)).toMatchObject({ seconds: 42, test: true });
    expect(await db.practiceSets.get(id)).not.toHaveProperty('reps');
  });

  it('refuses seconds that make no sense, both units, and a test without a result', async () => {
    for (const bad of [{ seconds: 0 }, { seconds: 1.5 }, { seconds: 10, reps: 3 }, { test: true }]) {
      await expect(addMicroSet(db, { ...hold, profileId, ...bad })).rejects.toThrow();
    }
  });
});

describe('takeBranch', () => {
  it('keeps the direction taken and lets it change', async () => {
    const run = await startJourney(db, profileId, 'push-up', '2026-12-23');
    await takeBranch(db, run, 'power');
    await takeBranch(db, run, 'power');
    expect((await db.journeyRuns.get(run))!.branchId).toBe('power');
    await takeBranch(db, run, 'handstand');
    expect((await db.journeyRuns.get(run))!.branchId).toBe('handstand');
  });

  it('refuses an unknown journey and an empty direction', async () => {
    await expect(takeBranch(db, 'nope', 'power')).rejects.toThrow();
    const run = await startJourney(db, profileId, 'push-up', '2026-12-23');
    await expect(takeBranch(db, run, '')).rejects.toThrow();
  });
});

describe('export and import', () => {
  it('still read a file from before forks existed', async () => {
    await startJourney(db, profileId, 'push-up', '2026-12-23');
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, { ...file, version: 6 });
    expect((await db.journeyRuns.toArray())[0]).not.toHaveProperty('branchId');
  });

  const known = {
    id: 'r',
    profileId: 'p',
    journeyId: 'push-up',
    startedOn: '2026-12-23',
    knownStepIds: ['push-up', 'incline-push-up', 'knee-push-up'],
  };

  it('keep the next step open for someone who was past the fork before it existed', async () => {
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    file.tables.journeyRuns = [known, { ...known, id: 's', journeyId: 'plank' }];
    await importAll(db, { ...file, version: 6 });
    expect((await db.journeyRuns.get('r'))!.branchId).toBe('power');
    expect(await db.journeyRuns.get('s')).not.toHaveProperty('branchId');
    // In a new file the same run is waiting at the fork.
    await importAll(db, file);
    expect(await db.journeyRuns.get('r')).not.toHaveProperty('branchId');
  });

  it('do the same for the data already on the device', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const before = new Dexie(name);
    before.version(5).stores({ journeyRuns: 'id, profileId' });
    await before.table('journeyRuns').bulkAdd([known, { ...known, id: 's', knownStepIds: ['push-up'] }]);
    before.close();
    const now = new WeekbeatDB(name);
    expect((await now.journeyRuns.get('r'))!.branchId).toBe('power');
    expect(await now.journeyRuns.get('s')).toEqual({ ...known, id: 's', knownStepIds: ['push-up'] });
    await now.delete();
  });

  it('keep journeys and holds', async () => {
    const run = await startJourney(db, profileId, 'plank', '2026-12-23');
    await setStepKnown(db, run, 'cat-plank', true);
    await takeBranch(db, run, 'power');
    await planSnacks(db, profileId, [{ exerciseId: 'plank', on: '2026-12-24', journeyId: 'plank' }]);
    await addMicroSet(db, {
      profileId,
      exerciseId: 'plank',
      at: '2026-12-23T10:00',
      seconds: 42,
      test: true,
      source: 'tap',
    });
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    const copy = new WeekbeatDB(`test-${crypto.randomUUID()}`);
    await importAll(copy, file);
    expect(await copy.journeyRuns.toArray()).toEqual(await db.journeyRuns.toArray());
    expect(await copy.plannedSnacks.toArray()).toEqual(await db.plannedSnacks.toArray());
    expect(await copy.practiceSets.toArray()).toEqual(await db.practiceSets.toArray());
    await copy.delete();
  });

  it('still read a file from before journeys existed', async () => {
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    delete file.tables.journeyRuns;
    delete file.tables.plannedSnacks;
    await importAll(db, { ...file, version: 5 });
    expect(await db.journeyRuns.count()).toBe(0);
    expect(await db.profiles.count()).toBe(1);
  });

  it('reject wrong rows', () => {
    const run = { id: 'r', profileId: 'p', journeyId: 'plank', startedOn: '2026-12-23' };
    expect(validateRows('journeyRuns', [run, { ...run, knownStepIds: ['plank'] }])).toBeNull();
    expect(validateRows('journeyRuns', [{ ...run, knownStepIds: [1] }])).toMatch(/knownStepIds/);
    expect(validateRows('journeyRuns', [{ ...run, branchId: 'power' }])).toBeNull();
    expect(validateRows('journeyRuns', [{ ...run, branchId: 3 }])).toMatch(/branchId/);
    expect(validateRows('journeyRuns', [{ ...run, score: 5 }])).toMatch(/score/);
    const snack = { id: 'n', profileId: 'p', exerciseId: 'plank', on: '2026-12-24' };
    expect(validateRows('plannedSnacks', [snack, { ...snack, journeyId: 'plank' }])).toBeNull();
    expect(validateRows('plannedSnacks', [{ ...snack, on: 'soon' }])).toMatch(/on/);
    const set = { id: 's', profileId: 'p', at: '2026-12-23T10:00', source: 'tap' };
    expect(validateRows('practiceSets', [{ ...set, exerciseId: 'plank', seconds: 30, test: true }])).toBeNull();
    expect(validateRows('practiceSets', [{ ...set, exerciseId: 'plank', seconds: 30, reps: 3 }])).toMatch(/not both/);
    expect(validateRows('practiceSets', [{ ...set, blockId: 'b', seconds: 30 }])).toMatch(/seconds/);
    expect(validateRows('practiceSets', [{ ...set, exerciseId: 'plank', test: true }])).toMatch(/test/);
  });
});

describe('step pictures', () => {
  const image = 'data:image/jpeg;base64,/9j/4AAQ';
  const picture = () => ({ profileId, journeyId: 'push-up', stepId: 'push-up', image });

  it('keeps one per step and removes it again', async () => {
    await setStepPicture(db, picture());
    await setStepPicture(db, { ...picture(), image: `${image}SkZJ` });
    const all = await db.stepPictures.toArray();
    expect(all).toHaveLength(1);
    expect(all[0]!.image).toBe(`${image}SkZJ`);
    await removeStepPicture(db, all[0]!.id);
    expect(await db.stepPictures.count()).toBe(0);
  });

  it('refuses anything but an embedded JPEG of a sensible size', async () => {
    for (const bad of [
      'https://example.org/a.jpg',
      'data:image/svg+xml;base64,AAAA',
      `${image}${'A'.repeat(2_000_000)}`,
    ]) {
      await expect(setStepPicture(db, { ...picture(), image: bad })).rejects.toThrow(/Picture/);
    }
    await expect(setStepPicture(db, { ...picture(), profileId: 'nope' })).rejects.toThrow(/Unknown/);
  });

  it('never leave the device, stay after a backup and go with their person', async () => {
    await setStepPicture(db, picture());
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    expect(JSON.stringify(file)).not.toContain('image/jpeg');
    await importAll(db, file);
    expect(await db.stepPictures.count()).toBe(1);
    await expect(importAll(db, { ...file, tables: { ...file.tables, stepPictures: [] } })).rejects.toThrow(/Unknown/);
    file.tables.profiles = [];
    await importAll(db, file);
    expect(await db.stepPictures.count()).toBe(0);
  });
});

describe('the weekly rhythm that comes with a journey (#177)', () => {
  const paths = async () => (await db.pathEnrollments.toArray()).map((e) => [e.pathId, e.endedOn ?? 'now']);

  it('starts with the journey, and an own rhythm stays', async () => {
    await startJourney(db, profileId, 'plank', '2026-12-23', 'strength-basics');
    expect(await paths()).toEqual([['strength-basics', 'now']]);
    await startJourney(db, profileId, 'straddle', '2026-12-24', 'stay-flexible');
    expect(await paths()).toEqual([['strength-basics', 'now']]);
  });

  it('comes next to a micro rhythm, and not again when a journey goes on', async () => {
    await enrollPath(db, profileId, 'stair-snacks', '2026-12-20');
    await startJourney(db, profileId, 'plank', '2026-12-23');
    await startJourney(db, profileId, 'plank', '2026-12-24', 'strength-basics');
    expect(await paths()).toEqual([['stair-snacks', 'now']]);
    await startJourney(db, profileId, 'dip', '2026-12-24', 'strength-basics');
    expect((await paths()).sort()).toEqual([
      ['stair-snacks', 'now'],
      ['strength-basics', 'now'],
    ]);
  });
});

describe('the push-up path becomes part of the push-up journey (#177)', () => {
  const today = toIsoDate(new Date());
  const walk = { id: 'e', pathId: 'push-up-skill', startedOn: '2026-10-05' };
  const other = { id: 'm', pathId: 'stair-snacks', startedOn: '2026-10-05' };
  const block = {
    id: 'b',
    exerciseId: 'knee-push-up',
    startOn: '2026-10-05',
    endOn: '2026-10-25',
    weekdays: [1, 3],
    test: { on: '2026-10-05', reps: 8 },
    retest: { on: '2026-10-26', reps: 12 },
  };

  it('in an older export file, once', async () => {
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    file.tables.pathEnrollments = [walk, other].map((e) => ({ ...e, profileId }));
    await importAll(db, { ...file, version: 8 });
    expect(await db.pathEnrollments.get('e')).toMatchObject({ pathId: 'push-up-skill', endedOn: today });
    expect(await db.pathEnrollments.get('m')).not.toHaveProperty('endedOn');
    const runs = await db.journeyRuns.toArray();
    expect(runs).toMatchObject([{ profileId, journeyId: 'push-up', knownStepIds: ['incline-push-up'] }]);
    const next = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, next);
    expect(await db.journeyRuns.toArray()).toEqual(runs);
  });

  it('in the data already on the device', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const before = new Dexie(name);
    before.version(7).stores({
      profiles: 'id, householdId',
      practiceBlocks: 'id, profileId, startOn',
      practiceSets: 'id, blockId, profileId, at',
      pathEnrollments: 'id, profileId',
      journeyRuns: 'id, profileId',
    });
    await before.table('profiles').add(await db.profiles.get(profileId));
    await before.table('pathEnrollments').add({ ...walk, profileId });
    await before.table('practiceBlocks').add({ ...block, profileId });
    before.close();
    const after = new WeekbeatDB(name);
    expect(await after.pathEnrollments.get('e')).toMatchObject({ endedOn: today });
    expect(await after.practiceBlocks.count()).toBe(1);
    const [run] = await after.journeyRuns.toArray();
    // The knee push-up shows from the person's own tests.
    expect(run).toMatchObject({ startedOn: '2026-10-05', knownStepIds: ['incline-push-up'] });
    await after.delete();
  });
});
