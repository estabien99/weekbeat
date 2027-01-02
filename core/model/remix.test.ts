import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { answerPattern, dayPartOf, forgetPattern, slotPatternId } from './patterns.ts';
import {
  chooseRemix,
  currentRemix,
  remixDirections,
  remixDue,
  remixOf,
  remixSpan,
  remixed,
  undoRemix,
} from './remix.ts';
import { ValidationError, createHousehold, setAudience, setHumour } from './repo.ts';
import type { Profile, Remix } from './types.ts';
import { validateRows } from './validate.ts';

let db: WeekbeatDB;
let id: string;
const now = async () => (await db.profiles.get(id))!;
beforeEach(async () => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
  const { profile } = await createHousehold(db, 'Nest', {
    name: 'Alex',
    lang: 'de',
    level: 'beginner',
    goal: { kind: 'sessions', target: 3 },
  });
  id = profile.id;
});
afterEach(async () => {
  await db.delete();
});

// 2026-12-25 is a Friday (date -d): the next Monday is the 28th.
const on = '2026-12-25';

describe('remix', () => {
  it('starts next Monday, for four weeks, or one when quieter; the newest wins', async () => {
    expect(remixSpan({ on, direction: 'louder' })).toEqual({ from: '2026-12-28', to: '2027-01-24' });
    expect(remixSpan({ on, direction: 'quieter' })).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    const remixes: Remix[] = [
      { on, direction: 'louder' },
      { on: '2027-01-01', direction: 'quieter' },
      { on: '2027-01-01', direction: 'later' },
    ];
    const at = (w: string) => remixOf({ remixes }, w)?.direction;
    expect(['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-25'].map(at)).toEqual([
      undefined,
      'louder',
      'quieter',
      'louder',
      undefined,
    ]);
  });

  it('changes what the planner sees only in its weeks', async () => {
    const p: Profile = { ...(await now()), hobbies: ['mtb'] };
    const week = (r: Omit<Remix, 'on'>, w = '2026-12-28') => remixed({ ...p, remixes: [{ on, ...r }] }, w);
    expect(week({ direction: 'louder' }).goals[0]!.target).toBe(4);
    expect(week({ direction: 'quieter' }).goals[0]!.target).toBe(2);
    expect(week({ direction: 'quieter' }, '2027-01-04').goals[0]!.target).toBe(3);
    expect(week({ direction: 'keep' }).goals).toEqual(p.goals);
    const tried = week({ direction: 'new', activityTypeId: 'bouldering' });
    expect(tried.hobbies).toEqual(['mtb', 'bouldering']);
    expect(tried.activityMix).toEqual([{ activityTypeId: 'bouldering', amount: 'more' }]);
  });

  it('offers only what fits the goal', async () => {
    const p = await now();
    const of = (target: number, weeklyMaxSessions?: number, kind: 'sessions' | 'minutes' = 'sessions') =>
      remixDirections({ ...p, goals: [{ kind, target }], game: { enabled: true, weeklyMaxSessions } });
    expect(of(3)).toEqual(['keep', 'new', 'quieter', 'louder']);
    expect(of(1)).toEqual(['keep', 'new', 'louder']);
    expect(of(7)).toEqual(['keep', 'new', 'quieter']);
    expect(of(3, 3)).toEqual(['keep', 'new', 'quieter']);
    expect(of(150, undefined, 'minutes')).toEqual(['keep', 'new', 'quieter']);
  });

  it('asks again after four weeks, and an answer can be undone', async () => {
    expect(remixDue(await now(), on)).toBe(true);
    await chooseRemix(db, id, { on, direction: 'keep' });
    expect(currentRemix(await now(), on)?.direction).toBe('keep');
    expect(remixDue(await now(), '2027-01-21')).toBe(false);
    expect(remixDue(await now(), '2027-01-22')).toBe(true);
    await undoRemix(db, id);
    expect((await now()).remixes).toBeUndefined();
    await chooseRemix(db, id, { on, direction: 'later' });
    expect(currentRemix(await now(), on)).toBeUndefined();
    await expect(chooseRemix(db, id, { on, direction: 'new' })).rejects.toThrow(ValidationError);
    await expect(chooseRemix(db, 'nobody', { on, direction: 'keep' })).rejects.toThrow(ValidationError);
    await expect(undoRemix(db, 'nobody')).rejects.toThrow(ValidationError);
  });
});

describe('answers to patterns and the humour setting', () => {
  it('saves an answer with its change, replaces it and forgets it', async () => {
    const slot = slotPatternId(true, 1, dayPartOf(18));
    expect(slot).toBe('slot-good:1:evening');
    await answerPattern(db, id, slot, 'use');
    await answerPattern(db, id, 'length:30', 'use', { sessionMin: 30 });
    await answerPattern(db, id, 'activity:yoga', 'use', { moreOf: 'yoga' });
    await answerPattern(db, id, slot, 'no', { sessionMin: 99 });
    const p = await now();
    expect(p.patternAnswers).toHaveLength(3);
    expect(p.patternAnswers).toContainEqual({ id: slot, answer: 'no' });
    expect(p.preferredSessionMin).toBe(30);
    expect(p.activityMix).toEqual([{ activityTypeId: 'yoga', amount: 'more' }]);
    for (const a of p.patternAnswers!) await forgetPattern(db, id, a.id);
    expect((await now()).patternAnswers).toBeUndefined();
    await expect(answerPattern(db, 'nobody', slot, 'use')).rejects.toThrow(ValidationError);
    await expect(forgetPattern(db, 'nobody', slot)).rejects.toThrow(ValidationError);
  });

  it('turns the audience off and on again, also over an export (#395)', async () => {
    await setAudience(db, id, false);
    const off = await now();
    expect(off.audience).toBe(false);
    await importAll(db, await exportAll(db));
    expect(await now()).toEqual(off);
    await setAudience(db, id, true);
    expect((await now()).audience).toBeUndefined();
    await expect(setAudience(db, 'nobody', false)).rejects.toThrow(ValidationError);
    expect(validateRows('profiles', [{ ...off, audience: 'no' }])).toContain('audience');
  });

  it('exports and imports all three, and refuses wrong values', async () => {
    await setHumour(db, id, 'cheeky');
    await answerPattern(db, id, 'together', 'use');
    await chooseRemix(db, id, { on, direction: 'new', activityTypeId: 'bouldering' });
    const before = await now();
    await importAll(db, await exportAll(db));
    expect(await now()).toEqual(before);
    await expect(setHumour(db, id, 'rude' as never)).rejects.toThrow(ValidationError);
    await expect(setHumour(db, 'nobody', 'off')).rejects.toThrow(ValidationError);
    expect(validateRows('profiles', [before])).toBeNull();
    expect(validateRows('profiles', [{ ...before, humour: 'rude' }])).toContain('humour');
    expect(validateRows('profiles', [{ ...before, remixes: [{ on, direction: 'up' }] }])).toContain('remixes');
  });
});
