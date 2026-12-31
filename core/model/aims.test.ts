import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_SONGS, MAX_WAITING_AIMS, endAim, noteOnAim, setAim, setRegulars, setSongs } from './aims.ts';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { createHousehold, endCollectGoal, reopenCollectGoal, saveCollectGoal, setBigGoal } from './repo.ts';
import type { Aim, AimSong, BigGoal, CollectGoal, RegularActivity } from './types.ts';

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
      activityTypeId: 'cycling',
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

describe('a day and its distance (#321)', () => {
  const JUNE = '2027-06-26';

  it('moves the day in front along when the big goal moves', async () => {
    await setAim(db, id, day({ name: 'Seerunde', with: 'Kim' }), TODAY);
    await setBigGoal(db, id, { ...lake, name: 'Bergtour', activityTypeId: 'hiking', date: JUNE }, TODAY);
    let p = await me();
    expect(p.aim).toEqual({
      id: 'lake',
      kind: 'day',
      since: TODAY,
      until: JUNE,
      activityTypeId: 'hiking',
      name: 'Bergtour',
      with: 'Kim',
    });
    await setBigGoal(db, id, { ...lake, date: JUNE }, TODAY);
    p = await me();
    expect(p.aim).not.toHaveProperty('name');
    // Ending the distance leaves the day.
    await setBigGoal(db, id, undefined, TODAY);
    expect(await me()).toMatchObject({ aim: { id: 'lake', until: JUNE } });
    expect((await me()).bigGoal).toBeUndefined();
  });

  it('leaves a goal of another kind alone', async () => {
    await setAim(db, id, aim({ until: '2027-03-01' }), TODAY);
    const before = (await me()).aim;
    await setBigGoal(db, id, lake, TODAY);
    expect((await me()).aim).toEqual(before);
  });

  it('starts a new goal once the day has passed, and keeps the old one', async () => {
    await setAim(db, id, day({ name: 'Seerunde' }), TODAY);
    await setBigGoal(db, id, { ...lake, date: '2027-09-04' }, '2027-06-20');
    const p = await me();
    expect(p.aim).toMatchObject({ kind: 'day', since: '2027-06-20', until: '2027-09-04' });
    expect(p.aim!.id).not.toBe('lake');
    expect(p.pastAims).toMatchObject([
      { id: 'lake', name: 'Seerunde', until: lake.date, bigGoal: lake, endedOn: '2027-06-20' },
    ]);
  });

  it('puts the true date with a day that was out of step, waiting and back in front', async () => {
    await setAim(db, id, day(), TODAY);
    await db.profiles.update(id, { bigGoal: { ...lake, date: JUNE } });
    await setAim(db, id, aim(), TODAY);
    expect((await me()).waitingAims).toMatchObject([{ id: 'lake', until: JUNE, bigGoal: { date: JUNE } }]);
    // One that waited without a date of its own gets the one of its distance.
    await db.profiles.update(id, { waitingAims: [{ id: 'old', kind: 'day', since: TODAY, bigGoal: lake }] });
    await setAim(db, id, (await me()).waitingAims![0]!, TODAY);
    expect((await me()).aim).toMatchObject({ id: 'old', until: lake.date, activityTypeId: 'cycling' });
  });
});

describe('a number and its goal (#322)', () => {
  const fifty: CollectGoal = { id: 'n', kind: 'total', unit: 'sessions', target: 50, since: TODAY };
  const counts = (over: Partial<Aim> = {}) => aim({ id: 'fifty', kind: 'number', collectId: 'n', ...over });
  beforeEach(() => saveCollectGoal(db, id, fifty, TODAY));

  it('ends the goal in front with its number, moves none up, and takes it back', async () => {
    await setAim(db, id, aim(), TODAY);
    await setAim(db, id, counts(), TODAY);
    const before = await me();
    const ended = await endCollectGoal(db, id, 'n', LATER);
    const p = await me();
    expect([p.aim, p.collectGoals, p.waitingAims?.map((a) => a.id)]).toEqual([undefined, undefined, ['fit']]);
    expect(p.pastAims).toEqual([{ ...counts(), endedOn: LATER, collectGoal: fifty }]);
    await reopenCollectGoal(db, id, fifty, ended, LATER);
    expect(await me()).toEqual(before);
  });

  it('ends one that waits, and puts it back in its place', async () => {
    for (const a of [aim({ id: 'a' }), counts(), aim({ id: 'b' }), aim({ id: 'c' })]) await setAim(db, id, a, TODAY);
    const before = await me();
    expect(before.waitingAims?.map((a) => a.id)).toEqual(['b', 'fifty', 'a']);
    const ended = await endCollectGoal(db, id, 'n', LATER);
    const p = await me();
    expect([p.aim?.id, p.waitingAims?.map((a) => a.id)]).toEqual(['c', ['b', 'a']]);
    // The rest can still come to the front.
    await setAim(db, id, p.waitingAims![0]!, LATER);
    await setAim(db, id, before.aim!, LATER);
    await reopenCollectGoal(db, id, fifty, ended, LATER);
    expect(await me()).toEqual(before);
  });

  it('lets the goal that came to the front meanwhile stay there', async () => {
    await setAim(db, id, counts(), TODAY);
    const ended = await endCollectGoal(db, id, 'n', LATER);
    await setAim(db, id, aim(), LATER);
    await reopenCollectGoal(db, id, fifty, ended, LATER);
    const p = await me();
    expect([p.aim?.id, p.waitingAims?.map((a) => a.id), p.pastAims]).toEqual(['fit', ['fifty'], undefined]);
  });

  it('keeps the number with a goal that was over before, also in the export file', async () => {
    await setAim(db, id, counts(), TODAY);
    await endAim(db, id, 'fifty', TODAY);
    const before = await me();
    const ended = await endCollectGoal(db, id, 'n', LATER);
    const after = await me();
    expect(after.pastAims).toEqual([{ ...counts(), endedOn: TODAY, collectGoal: fifty }]);
    const other = new WeekbeatDB('aims-number-import');
    await importAll(other, JSON.parse(JSON.stringify(await exportAll(db))));
    expect(await other.profiles.get(id)).toEqual(after);
    await reopenCollectGoal(db, id, fifty, ended, LATER);
    expect(await me()).toEqual(before);
  });

  it('changes nothing for a number that is not there', async () => {
    const before = await me();
    expect(await endCollectGoal(db, id, 'none', TODAY)).toEqual({ waiting: [] });
    expect(await me()).toEqual(before);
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

describe('the set list of a goal (#347)', () => {
  const songs: AimSong[] = [
    { id: 'a', kind: 'total', unit: 'km', target: 10, activityTypeId: 'jogging' },
    { id: 'b', kind: 'once', target: 7.5, activityTypeId: 'jogging', mine: true },
    { id: 'c', kind: 'weeks', target: 3, per: 2 },
    { id: 'd', kind: 'step', stepId: 'x' },
    { id: 'e', kind: 'own', text: ' Zum See ', doneOn: TODAY },
  ];

  it('stays with its goal while that waits, and comes through a backup', async () => {
    await setAim(db, id, aim(), TODAY);
    await setSongs(db, id, 'fit', songs);
    await setAim(db, id, day(), TODAY);
    await setSongs(db, id, 'lake', songs.slice(0, 1));
    const p = await me();
    expect(p.waitingAims?.[0]?.songs?.map((s) => s.text ?? s.target)).toEqual([10, 7.5, 3, undefined, 'Zum See']);
    expect(p.aim?.songs).toHaveLength(1);
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    expect(await me()).toEqual(p);
    file.tables.profiles[0].aim.songs[0].kind = 'other';
    await expect(importAll(db, file)).rejects.toThrow(/songs/);
    await setSongs(db, id, 'lake', []);
    expect((await me()).aim).not.toHaveProperty('songs');
  });

  it('refuses amounts and words that say nothing, and more than a screen holds', async () => {
    await setAim(db, id, aim(), TODAY);
    const put = (...list: Partial<AimSong>[]) => setSongs(db, id, 'fit', list as AimSong[]);
    for (const target of [0, 2.5, Number.NaN, 1e12])
      await expect(put({ ...songs[0], target })).rejects.toMatchObject({ field: 'collectTarget' });
    for (const text of [' ', 'x'.repeat(81)])
      await expect(put({ id: 'e', kind: 'own', text })).rejects.toMatchObject({ field: 'song' });
    await expect(put(...Array.from({ length: MAX_SONGS + 1 }, () => songs[0]!))).rejects.toMatchObject({
      field: 'songMany',
    });
  });
});

describe('what the person says about a goal (#372)', () => {
  it('notes a look and how the day went, moves nothing, and comes through a backup', async () => {
    await setAim(db, id, aim({ since: '2026-11-01', lookAgainOn: LATER }), TODAY);
    await setAim(db, id, day(), TODAY);
    await noteOnAim(db, id, 'fit', { lookedOn: TODAY });
    // Their own day is still ahead, so it stays; once it has come, the look answers it.
    expect((await me()).waitingAims).toMatchObject([{ id: 'fit', lookedOn: TODAY, lookAgainOn: LATER }]);
    await noteOnAim(db, id, 'fit', { lookedOn: LATER });
    expect((await me()).waitingAims![0]).not.toHaveProperty('lookAgainOn');
    await noteOnAim(db, id, 'lake', { went: 'partly' });
    expect(await me()).toMatchObject({ aim: { id: 'lake', went: 'partly' }, bigGoal: lake });
    await endAim(db, id, 'lake', LATER);
    const file = await exportAll(db);
    const other = new WeekbeatDB(`aims-${n++}`);
    await importAll(other, file);
    expect((await other.profiles.get(id))!.pastAims).toMatchObject([{ id: 'lake', went: 'partly' }]);
  });
});
