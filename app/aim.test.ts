import 'fake-indexeddb/auto';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AIM_KINDS,
  createHousehold,
  endCollectGoal,
  noteOnAim,
  setBigGoal,
  type Aim,
  type BigGoal,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { WeekbeatDB } from '../core/model/db.ts';
import { aimDue, aimTitle, aimWhen, besides, draftOf, leadingAim, missingIn, saveAim, sportOf } from './aim.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { poolJourney } from './surpriseJourney.ts';
import de from './i18n/de.json';
import en from './i18n/en.json';

const TODAY = '2026-12-30';
const SOON = '2027-01-09';
let db: WeekbeatDB;
let id: string;
let n = 0;
beforeEach(async () => {
  db = new WeekbeatDB(`aim-${n++}`);
  const goal = { kind: 'sessions' as const, target: 3 };
  id = (await createHousehold(db, 'Home', { name: 'A', lang: 'de', level: 'beginner', goal })).profile.id;
});
const me = async () => (await db.profiles.get(id))!;
const lake: BigGoal = {
  activityTypeId: 'cycling',
  distanceKm: 100,
  date: '2027-06-12',
  from: { distanceKm: 40, durationMin: 120 },
  since: '2026-12-01',
};
const none = { logs: [], runs: [], sets: [], blocks: [], sessions: [] };
const t = ((key: string, o: Record<string, unknown> = {}) => {
  const find = (k: string) => k.split('.').reduce<unknown>((at, p) => (at as Record<string, unknown>)?.[p], de);
  return String(find(key) ?? find(`${key}_other`)).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(o[k]));
}) as unknown as TFunction;

describe('the goal in front', () => {
  it('starts what it is about, and leaves the weekly goal alone', async () => {
    await saveAim(db, id, { kind: 'sport', activityTypeId: 'tennis' }, TODAY);
    expect(await me()).toMatchObject({ aim: { kind: 'sport', activityTypeId: 'tennis' }, hobbies: ['tennis'] });
    await saveAim(db, id, { kind: 'skill', journeyId: 'handstand' }, TODAY);
    expect(await db.journeyRuns.toArray()).toMatchObject([{ journeyId: 'handstand' }]);
    await saveAim(db, id, { kind: 'number', counts: 'sessions', target: '50', with: 'Kim' }, TODAY, { before: 'over' });
    const p = await me();
    expect(p.collectGoals).toMatchObject([{ kind: 'total', unit: 'sessions', target: 50, since: TODAY }]);
    expect(p.aim).toMatchObject({ kind: 'number', collectId: p.collectGoals![0]!.id, with: 'Kim' });
    expect([p.waitingAims?.map((a) => a.kind), p.pastAims?.map((a) => a.kind)]).toEqual([['sport'], ['skill']]);
    expect(p.goals).toEqual([{ kind: 'sessions', target: 3 }]);
  });

  it('changes one in place: a number keeps what it counted, another kind of number starts anew', async () => {
    await saveAim(db, id, { kind: 'number', counts: 'exercise:push-up', target: '500' }, TODAY);
    const first = (await me()).aim!;
    const draft = draftOf(first, await me());
    expect(draft).toMatchObject({ counts: 'exercise:push-up', target: '500' });
    await saveAim(db, id, { ...draft, target: '800' }, SOON, { old: first });
    let p = await me();
    expect(p.aim).toMatchObject({ id: first.id, collectId: first.collectId });
    expect(p.collectGoals).toMatchObject([{ target: 800, since: TODAY }]);
    await saveAim(db, id, { ...draft, counts: 'days', target: '30' }, SOON, { old: p.aim });
    p = await me();
    expect(p.collectGoals).toHaveLength(2);
    expect(p.collectGoals![1]).toMatchObject({ unit: 'days', since: SOON });
    expect(p.waitingAims).toBeUndefined();
  });

  it('keeps a number going when its amount, sport or end changes (#347)', async () => {
    const run = {
      kind: 'number',
      counts: 'km',
      about: 'activity:jogging',
      target: '300',
      span: 'year',
      year: 2027,
    } as const;
    await saveAim(db, id, run, TODAY);
    let p = await me();
    expect(p.collectGoals).toMatchObject([
      { kind: 'year', year: 2027, unit: 'km', target: 300, activityTypeIds: ['jogging'] },
    ]);
    expect(p).toMatchObject({ aim: { until: '2027-12-31' }, hobbies: ['jogging'] });
    const draft = draftOf(p.aim!, p);
    expect(draft).toMatchObject(run);
    await saveAim(db, id, { ...draft, target: '100', span: 'open' }, SOON, { old: p.aim! });
    p = await me();
    expect(p.collectGoals).toMatchObject([{ kind: 'total', target: 100, since: TODAY, activityTypeIds: ['jogging'] }]);
    expect(p.collectGoals).toHaveLength(1);
    expect(p.aim!.until).toBeUndefined();
    expect(missingIn({ ...draft, span: 'day', until: undefined })).toBe('aimDay');
  });

  it('brings swimming along with a skill that is learned in the pool (#347)', async () => {
    const pool = journeys.find((j) => poolJourney(j))!;
    await saveAim(db, id, { kind: 'skill', journeyId: pool.id }, TODAY);
    expect(await me()).toMatchObject({ aim: { activityTypeId: 'swimming-laps' }, hobbies: ['swimming-laps'] });
    expect(sportOf({ kind: 'skill', journeyId: 'handstand' })).toBeUndefined();
    expect(sportOf({ kind: 'number', counts: 'exercise:push-up', about: 'activity:jogging' })).toBeUndefined();
  });

  it('takes a big goal from before as the one in front, and lets it wait with its distance', async () => {
    await setBigGoal(db, id, lake, TODAY);
    expect(leadingAim(await me())).toMatchObject({ kind: 'day', until: lake.date });
    await saveAim(db, id, { kind: 'fitter' }, TODAY);
    const p = await me();
    expect(p).toMatchObject({ aim: { kind: 'fitter' }, waitingAims: [{ kind: 'day', bigGoal: lake }] });
    expect(p.bigGoal).toBeUndefined();
    expect(besides(p)).toBeUndefined();
  });

  it('lets a big goal from its own page lead while nothing else does', async () => {
    await saveAim(db, id, { kind: 'open' }, TODAY);
    await setBigGoal(db, id, lake, TODAY);
    expect(leadingAim(await me())).toMatchObject({ kind: 'day', bigGoal: lake });
    expect(besides(await me())).toBeUndefined();
    await saveAim(db, id, { kind: 'fitter' }, TODAY);
    const p = await me();
    expect([p.aim?.kind, p.waitingAims?.map((a) => a.kind)]).toEqual(['fitter', ['day']]);
  });

  it('asks about a big day from before that has passed, and lets it go', async () => {
    await setBigGoal(db, id, { ...lake, date: SOON }, TODAY);
    const front = leadingAim(await me())!;
    expect(aimDue(front, await me(), '2027-01-10', none)).toBe('over');
    await saveAim(db, id, { kind: 'fitter' }, '2027-01-10', { before: 'over' });
    const p = await me();
    expect([p.aim?.kind, p.bigGoal, p.pastAims?.map((a) => a.kind)]).toEqual(['fitter', undefined, ['day']]);
  });

  it('moves the day with its distance, and drops the distance with the sport', async () => {
    await setBigGoal(db, id, lake, TODAY);
    const old = leadingAim(await me())!;
    await saveAim(db, id, { ...draftOf(old, await me()), until: '2027-07-03' }, TODAY, { old });
    let p = await me();
    expect(p).toMatchObject({ aim: { until: '2027-07-03' }, bigGoal: { date: '2027-07-03', distanceKm: 100 } });
    expect(p.waitingAims).toBeUndefined();
    await saveAim(db, id, { ...draftOf(p.aim!, p), activityTypeId: 'jogging' }, TODAY, { old: p.aim });
    p = await me();
    expect(p.bigGoal).toBeUndefined();
  });

  it('stays on the new date when the day moved on its own page (#321)', async () => {
    const JUNE = '2027-06-26';
    await saveAim(db, id, { kind: 'day', until: lake.date, activityTypeId: 'cycling' }, TODAY);
    await setBigGoal(db, id, lake, TODAY);
    await setBigGoal(db, id, { ...lake, date: JUNE }, TODAY);
    let old = leadingAim(await me())!;
    expect(aimDue(old, await me(), '2027-06-13', none)).toBeUndefined();
    await saveAim(db, id, { ...draftOf(old, await me()), name: 'Seerunde' }, TODAY, { old });
    let p = await me();
    expect(p).toMatchObject({ aim: { until: JUNE, name: 'Seerunde' }, bigGoal: { date: JUNE, name: 'Seerunde' } });
    // Out of step from before: the date the weeks are planned for counts, also after the next change.
    await db.profiles.update(id, { aim: { ...p.aim!, until: lake.date } });
    old = leadingAim(await me())!;
    expect(old.until).toBe(JUNE);
    await saveAim(db, id, { ...draftOf(old, await me()), with: 'Kim' }, TODAY, { old });
    p = await me();
    expect([p.aim!.until, p.bigGoal!.date, p.aim!.with]).toEqual([JUNE, JUNE, 'Kim']);
  });

  it('keeps the name of a big goal from before when it changes here', async () => {
    await setBigGoal(db, id, { ...lake, name: 'Seerunde' }, TODAY);
    const old = leadingAim(await me())!;
    const draft = draftOf(old, await me());
    expect(draft.name).toBe('Seerunde');
    await saveAim(db, id, draft, TODAY, { old });
    expect(await me()).toMatchObject({ aim: { name: 'Seerunde' }, bigGoal: { name: 'Seerunde' } });
  });

  it('still says what a goal that is over counted (#322)', async () => {
    await saveAim(db, id, { kind: 'number', counts: 'sessions', target: '50' }, TODAY);
    const title = aimTitle((await me()).aim!, await me(), t, 'de');
    expect(title).toContain('50');
    await endCollectGoal(db, id, (await me()).collectGoals![0]!.id, TODAY);
    const p = await me();
    expect(aimTitle(p.pastAims![0]!, p, t, 'de')).toBe(title);
  });

  it('knows what is still missing', () => {
    expect(AIM_KINDS.map((kind) => missingIn({ kind }))).toEqual([
      undefined,
      'activity',
      'aimDay',
      'journey',
      'collectTarget',
      undefined,
      undefined,
    ]);
  });

  it('asks again only when there is a reason', async () => {
    const p = await me();
    const aim = (over: Partial<Aim>): Aim => ({ id: 'a', kind: 'fitter', since: '2026-12-10', ...over });
    const due = (over: Partial<Aim>, profile = p) => aimDue(aim(over), profile, TODAY, none);
    expect(due({})).toBeUndefined();
    expect(due({ until: TODAY, lookAgainOn: SOON })).toBeUndefined();
    expect(due({ until: '2026-12-29' })).toBe('over');
    expect(due({ lookAgainOn: TODAY })).toBe('look');
    const goal = { id: 'n', kind: 'total' as const, unit: 'sessions' as const, target: 1, since: '2026-12-01' };
    const counted = { ...p, collectGoals: [goal] };
    expect(due({ kind: 'number', collectId: 'n' }, counted)).toBeUndefined();
    const run = { id: 'r', profileId: id, activityTypeId: 'jogging', start: '2026-12-10T08:00', durationMin: 30 };
    const facts = { ...none, logs: [{ ...run, source: 'manual' as const }] };
    expect(aimDue(aim({ kind: 'number', collectId: 'n' }), counted, TODAY, facts)).toBe('reached');
  });

  it('is reached when the skill can be done', async () => {
    await saveAim(db, id, { kind: 'skill', journeyId: 'push-up' }, TODAY);
    const p = await me();
    const journey = journeys.find((j) => j.id === 'push-up')!;
    const runs = await db.journeyRuns.toArray();
    const known = (count: number) =>
      runs.map((r) => ({ ...r, knownStepIds: journey.steps.slice(0, count).map((s) => s.id) }));
    const due = (count: number) => aimDue(p.aim!, p, TODAY, { ...none, runs: known(count) });
    expect(due(journey.steps.length - 1)).toBeUndefined();
    expect(due(journey.steps.length)).toBe('reached');
  });

  it('says itself in a few words', async () => {
    const p = await me();
    const aim = (over: Partial<Aim>): Aim => ({ id: 'a', kind: 'fitter', since: TODAY, ...over });
    expect(aimTitle(aim({}), p, t, 'de')).toBe('Fitter werden');
    expect(aimTitle(aim({ kind: 'sport', activityTypeId: 'tennis' }), p, t, 'de')).toBe('Besser werden: Tennis');
    expect(aimTitle(aim({ kind: 'day', name: 'Prüfung' }), p, t, 'de')).toBe('Prüfung');
    const when = (over: Partial<Aim>) => aimWhen(aim(over), t, TODAY, (d) => d);
    expect(when({ until: SOON, with: 'Kim' })).toEqual([`bis ${SOON}`, 'mit Kim']);
    expect(when({ kind: 'day', until: TODAY })).toEqual([de.bigGoal.line.today]);
    expect(when({ until: '2026-12-01' })).toEqual([]);
    expect(Object.keys(en.aim.kinds)).toEqual([...AIM_KINDS]);
  });
});

describe('looking at the goal again (#372)', () => {
  const since = '2026-12-01';
  const on = async (today: string, over: Partial<Aim> = {}, profile: Partial<Profile> = {}) =>
    aimDue({ id: 'a', kind: 'fitter', since, ...over }, { ...(await me()), ...profile }, today, none);

  it('asks once in four weeks, and lets go by itself after a week', async () => {
    expect(await on('2026-12-28')).toBeUndefined();
    expect(await on('2026-12-29')).toBe('look');
    expect(await on('2027-01-04')).toBe('look');
    expect(await on('2027-01-05')).toBeUndefined();
    expect(await on('2027-01-26')).toBe('look');
  });

  it('is quiet after an answer, before a day of their own, in a pause and without a goal', async () => {
    expect(await on('2026-12-30', { lookedOn: '2026-12-29' })).toBeUndefined();
    expect(await on('2027-01-26', { lookedOn: '2026-12-29' })).toBe('look');
    expect(await on('2026-12-30', { lookAgainOn: '2027-01-20' })).toBeUndefined();
    expect(await on('2027-01-20', { lookAgainOn: '2027-01-20' })).toBe('look');
    expect(await on('2026-12-30', { kind: 'week' })).toBeUndefined();
    expect(await on('2026-12-30', {}, { pausedUntil: '2027-01-10' })).toBeUndefined();
  });

  it('keeps the look when the goal changes, and how it went only for the same day', async () => {
    await saveAim(db, id, { kind: 'day', until: SOON }, TODAY);
    const first = (await me()).aim!;
    await noteOnAim(db, id, first.id, { went: 'no' });
    await noteOnAim(db, id, first.id, { lookedOn: TODAY });
    let old = (await me()).aim!;
    await saveAim(db, id, { ...draftOf(old, await me()), name: 'Lauf' }, TODAY, { old });
    old = (await me()).aim!;
    expect(old).toMatchObject({ went: 'no', lookedOn: TODAY, name: 'Lauf' });
    await saveAim(db, id, { ...draftOf(old, await me()), until: '2027-02-20' }, TODAY, { old });
    expect((await me()).aim).not.toHaveProperty('went');
  });
});

describe('how much of a skill in one go (#372)', () => {
  it('waits for the person’s own number, and can go without one again', async () => {
    const journey = journeys.find((j) => j.id === 'pull-up')!;
    await saveAim(db, id, { kind: 'skill', journeyId: journey.id, mark: '5' }, TODAY);
    const known = async () =>
      (await db.journeyRuns.toArray()).map((r) => ({ ...r, knownStepIds: journey.steps.map((s) => s.id) }));
    const old = (await me()).aim!;
    const due = async (sets: PracticeSet[] = []) =>
      aimDue(old, await me(), TODAY, { ...none, runs: await known(), sets });
    const five = { id: 's', profileId: id, exerciseId: 'pull-up', at: `${TODAY}T08:00`, reps: 5, source: 'tap' };
    expect(await due()).toBeUndefined();
    expect(await due([five as PracticeSet])).toBe('reached');
    const draft = draftOf(old, await me(), await db.journeyRuns.toArray());
    expect(draft.mark).toBe('5');
    await saveAim(db, id, { ...draft, mark: ' ' }, TODAY, { old });
    expect((await db.journeyRuns.toArray())[0]).not.toHaveProperty('mark');
    expect(await due()).toBe('reached');
  });

  it('takes whole numbers only', () => {
    const wrong = (mark: string) => missingIn({ kind: 'skill', journeyId: 'pull-up', mark });
    expect(['', '5'].map(wrong)).toEqual([undefined, undefined]);
    expect(['0', 'x', '2,5', '10000'].map(wrong)).toEqual(['mark', 'mark', 'mark', 'mark']);
  });
});
