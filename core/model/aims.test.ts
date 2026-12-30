import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_WAITING_AIMS, endAim, setAim, setRegulars } from './aims.ts';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { createHousehold, saveCollectGoal, setBigGoal } from './repo.ts';
import type { Aim, BigGoal, RegularActivity } from './types.ts';

const TODAY = '2026-12-30';
const LATER = '2027-01-10';
let db: WeekbeatDB;
let id: string;
let n = 0;
beforeEach(async () => {
  db = new WeekbeatDB(`aims-${n++}`);
  const { profile } = await createHousehold(db, 'Home', {
    name: 'A',
    lang: 'de',
    level: 'beginner',
    goal: { kind: 'sessions', target: 3 },
  });
  id = profile.id;
});
const me = async () => (await db.profiles.get(id))!;
const aim = (over: Partial<Aim> = {}): Aim => ({ id: 'fit', kind: 'fitter', since: TODAY, ...over });
const lake: BigGoal = {
  activityTypeId: 'cycling',
  distanceKm: 100,
  date: '2027-06-12',
  from: { distanceKm: 40, durationMin: 120 },
  since: TODAY,
};
const day = (over: Partial<Aim> = {}) => aim({ id: 'lake', kind: 'day', until: lake.date, bigGoal: lake, ...over });

describe('one goal in front (#288)', () => {
  it('lets the one before it wait, and swaps them back with everything they had', async () => {
    await setAim(db, id, day({ name: ' Zum See ', with: ' Kim ' }), TODAY);
    expect((await me()).aim).toEqual({
      id: 'lake',
      kind: 'day',
      since: TODAY,
      until: lake.date,
      name: 'Zum See',
      with: 'Kim',
    });
    expect((await me()).bigGoal).toEqual(lake);

    // Waiting it steers nothing, but keeps its distance.
    await setAim(db, id, aim(), TODAY);
    let p = await me();
    expect(p.aim?.id).toBe('fit');
    expect(p.bigGoal).toBeUndefined();
    expect(p.waitingAims).toMatchObject([{ id: 'lake', bigGoal: lake }]);
    expect(p.goals).toEqual([{ kind: 'sessions', target: 3 }]);

    await setAim(db, id, p.waitingAims![0]!, LATER);
    p = await me();
    expect([p.aim?.id, p.bigGoal, p.waitingAims?.map((a) => a.id)]).toEqual(['lake', lake, ['fit']]);
  });

  it('changes the one in front without losing its distance, or takes the distance off', async () => {
    await setAim(db, id, day(), TODAY);
    await setAim(db, id, { ...(await me()).aim!, with: 'Kim' }, TODAY);
    expect(await me()).toMatchObject({ aim: { with: 'Kim' }, bigGoal: lake });
    expect((await me()).waitingAims).toBeUndefined();
    await setAim(db, id, { ...(await me()).aim!, bigGoal: undefined }, TODAY);
    expect((await me()).bigGoal).toBeUndefined();
    await setAim(db, id, day(), TODAY);
    await setAim(db, id, aim({ id: 'lake', kind: 'week' }), TODAY);
    expect((await me()).bigGoal).toBeUndefined();
  });

  it('never loses a big goal from before', async () => {
    await setBigGoal(db, id, lake, TODAY);
    await setAim(db, id, aim(), TODAY);
    expect((await me()).bigGoal).toEqual(lake);
    await setAim(db, id, aim({ id: 'exam', kind: 'day', until: '2027-02-01' }), TODAY);
    const p = await me();
    expect(p.bigGoal).toBeUndefined();
    expect(p.waitingAims).toMatchObject([{ id: 'fit' }, { kind: 'day', bigGoal: lake }]);
  });

  it('moves a big goal from before to the front without a double', async () => {
    await setBigGoal(db, id, lake, TODAY);
    await setAim(db, id, day(), TODAY);
    expect(await me()).toMatchObject({ aim: { id: 'lake' }, bigGoal: lake });
    expect((await me()).waitingAims).toBeUndefined();
  });

  it('forgets "I don\'t know yet" once there is a goal', async () => {
    for (const before of ['waits', 'over'] as const) {
      await setAim(db, id, aim({ id: 'open', kind: 'open' }), TODAY, 'over');
      await setAim(db, id, aim(), TODAY, before);
    }
    const p = await me();
    expect([p.aim?.id, p.waitingAims, p.pastAims?.map((a) => a.id)]).toEqual(['fit', undefined, ['fit']]);
  });

  it('ends one, in front or waiting, and moves none up', async () => {
    await setAim(db, id, aim(), TODAY);
    await setAim(db, id, day(), TODAY);
    await endAim(db, id, 'lake', LATER);
    expect(await me()).toMatchObject({ pastAims: [{ id: 'lake', bigGoal: lake, endedOn: LATER }] });
    expect([(await me()).aim, (await me()).bigGoal]).toEqual([undefined, undefined]);
    await endAim(db, id, 'fit', LATER);
    expect((await me()).waitingAims).toBeUndefined();
    await endAim(db, id, 'nobody', LATER);
    expect((await me()).pastAims).toHaveLength(2);
    await setAim(db, id, aim({ id: 'a' }), LATER);
    await setAim(db, id, aim({ id: 'b' }), LATER, 'over');
    expect((await me()).pastAims?.map((a) => a.id)).toEqual(['lake', 'fit', 'a']);
    expect((await me()).waitingAims).toBeUndefined();
  });

  it('refuses what is missing or lies behind, but keeps a day that has passed since', async () => {
    const bad: [Partial<Aim>, string][] = [
      [{ kind: 'sport' }, 'activity'],
      [{ kind: 'skill' }, 'journey'],
      [{ kind: 'number' }, 'collectTarget'],
      [{ kind: 'number', collectId: 'none' }, 'collectTarget'],
      [{ until: TODAY }, 'aimDay'],
      [{ lookAgainOn: 'soon' }, 'aimDay'],
      [{ kind: 'day', bigGoal: { ...lake, distanceKm: 0 } }, 'distanceKm'],
    ];
    for (const [over, field] of bad) await expect(setAim(db, id, aim(over), TODAY)).rejects.toMatchObject({ field });
    await expect(setAim(db, 'x', aim(), TODAY)).rejects.toMatchObject({ field: 'profile' });
    await setAim(db, id, aim({ lookAgainOn: '2027-01-05' }), TODAY);
    await setAim(db, id, { ...(await me()).aim!, name: 'Fit' }, LATER);
    expect((await me()).aim).toMatchObject({ name: 'Fit', lookAgainOn: '2027-01-05' });
  });

  it('keeps a few waiting at most', async () => {
    for (let i = 0; i <= MAX_WAITING_AIMS; i++) await setAim(db, id, aim({ id: `a${i}` }), TODAY);
    await expect(setAim(db, id, aim({ id: 'more' }), TODAY)).rejects.toMatchObject({ field: 'aimMany' });
    await setAim(db, id, aim({ id: 'more' }), TODAY, 'over');
    expect((await me()).waitingAims).toHaveLength(MAX_WAITING_AIMS);
  });

  it('goes into the export file and back', async () => {
    await saveCollectGoal(
      db,
      id,
      { id: 'bet', kind: 'total', unit: 'km', target: 500, since: TODAY, activityTypeIds: ['jogging'] },
      TODAY,
    );
    await setAim(db, id, day(), TODAY);
    await setAim(db, id, aim({ id: 'bet', kind: 'number', collectId: 'bet', until: '2027-06-01' }), TODAY);
    await setAim(db, id, aim(), TODAY, 'over');
    await setRegulars(db, id, [{ id: 'dog', activityTypeId: 'brisk-walking', days: [5, 1, 1], durationMin: 30 }]);
    const before = await me();
    expect(before.regulars![0]!.days).toEqual([1, 5]);
    const file = await exportAll(db);
    const other = new WeekbeatDB('aims-import');
    await importAll(other, JSON.parse(JSON.stringify(file)));
    expect(await other.profiles.get(id)).toEqual(before);
    // A file from before still comes in.
    const old = { ...file, version: 27, tables: { ...file.tables, profiles: [{ ...before, aim: undefined }] } };
    await expect(importAll(other, old)).resolves.toBeUndefined();
  });
});

describe('what a person does anyway', () => {
  it('needs an activity, a day and a length, and can be emptied', async () => {
    const dog: RegularActivity = { id: 'dog', activityTypeId: 'brisk-walking', days: [1], durationMin: 30 };
    const bad: [Partial<RegularActivity>, string][] = [
      [{ activityTypeId: '' }, 'activity'],
      [{ days: [] }, 'day'],
      [{ durationMin: 0 }, 'durationMin'],
    ];
    for (const [over, field] of bad)
      await expect(setRegulars(db, id, [{ ...dog, ...over }])).rejects.toMatchObject({ field });
    await setRegulars(db, id, [dog]);
    await setRegulars(db, id, []);
    expect('regulars' in (await me())).toBe(false);
  });
});
