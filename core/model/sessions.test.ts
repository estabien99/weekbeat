import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB } from './db.ts';
import { mergedSessions } from './merge.ts';
import { ValidationError, createHousehold } from './repo.ts';
import {
  CHANGED_WHY,
  OWN_WHY,
  acceptSessions,
  addOwnSession,
  applyReplan,
  chooseMeans,
  completeSession,
  editSession,
  logActivity,
  removeSession,
  setSessionLength,
  setSessionStatus,
} from './sessions.ts';
import type { PlannedSession } from './types.ts';

const session = (over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: 's1',
  profileId: 'p',
  activityTypeId: 'yoga',
  start: '2026-11-23T18:00',
  durationMin: 45,
  why: { de: 'x', en: 'x' },
  status: 'proposed',
  ...over,
});

let db: WeekbeatDB;
beforeEach(() => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('planned sessions', () => {
  it('accepts proposals idempotently', async () => {
    await acceptSessions(db, [session(), session({ id: 's2' })]);
    await acceptSessions(db, [session()]);
    expect((await db.plannedSessions.toArray()).map((s) => [s.id, s.status])).toEqual([
      ['s1', 'accepted'],
      ['s2', 'accepted'],
    ]);
  });

  it('marks sessions done or missed', async () => {
    await acceptSessions(db, [session()]);
    await setSessionStatus(db, 's1', 'done');
    expect((await db.plannedSessions.get('s1'))?.status).toBe('done');
    await setSessionStatus(db, 's1', 'done'); // same status again is fine
    await expect(setSessionStatus(db, 'nope', 'missed')).rejects.toThrow(/Unknown/);
  });

  it('changes a session length to whole minutes only', async () => {
    await acceptSessions(db, [session()]);
    await setSessionLength(db, 's1', 25);
    expect((await db.plannedSessions.get('s1'))?.durationMin).toBe(25);
    await expect(setSessionLength(db, 's1', 0)).rejects.toThrow(/whole number/);
    await expect(setSessionLength(db, 's1', 12.5)).rejects.toThrow(/whole number/);
    await expect(setSessionLength(db, 'nope', 20)).rejects.toThrow(/Unknown/);
  });

  it('applies a replan offer without losing the original', async () => {
    await acceptSessions(db, [session()]);
    await applyReplan(db, { replaces: 's1', session: session({ id: 's1b', start: '2026-11-24T18:00' }) }, 'moved');
    expect((await db.plannedSessions.get('s1'))?.status).toBe('moved');
    expect((await db.plannedSessions.get('s1b'))?.status).toBe('accepted');

    await acceptSessions(db, [session({ id: 's3' }), session({ id: 's4' })]);
    await applyReplan(db, { replaces: 's3' }, 'missed');
    await applyReplan(db, { replaces: 's4' }, 'moved');
    expect((await db.plannedSessions.get('s3'))?.status).toBe('missed');
    expect((await db.plannedSessions.get('s4'))?.status).toBe('skipped');
    await expect(applyReplan(db, { replaces: 'nope' }, 'missed')).rejects.toThrow(/Unknown/);
  });
});

describe('manual log', () => {
  let me: string;
  beforeEach(async () => {
    me = (
      await createHousehold(db, 'Nest', {
        name: 'Anna',
        lang: 'de',
        level: 'beginner',
        goal: { kind: 'sessions', target: 2 },
      })
    ).profile.id;
  });

  it('saves an unplanned activity as a manual log', async () => {
    const log = await logActivity(db, {
      profileId: me,
      activityTypeId: 'walking',
      start: '2026-11-22T10:00',
      durationMin: 40,
    });
    expect(log).toMatchObject({ source: 'manual', activityTypeId: 'walking', durationMin: 40 });
    expect(await db.loggedActivities.count()).toBe(1);
  });

  it('merges with a log of the same session instead of counting twice', async () => {
    await logActivity(db, { profileId: me, activityTypeId: 'walking', start: '2026-11-22T10:00', durationMin: 40 });
    await logActivity(db, { profileId: me, activityTypeId: 'walking', start: '2026-11-22T10:05', durationMin: 35 });
    expect(mergedSessions(await db.loggedActivities.toArray(), [])).toHaveLength(1);
  });

  it('rejects bad input', async () => {
    const ok = { profileId: me, activityTypeId: 'walking', start: '2026-11-22T10:00', durationMin: 40 };
    await expect(logActivity(db, { ...ok, durationMin: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(logActivity(db, { ...ok, start: 'today' })).rejects.toBeInstanceOf(ValidationError);
    await expect(logActivity(db, { ...ok, activityTypeId: ' ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(logActivity(db, { ...ok, profileId: 'nobody' })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('week editor', () => {
  const own = { activityTypeId: 'yoga', start: '2026-11-25T07:00', durationMin: 20 };
  const person = async () =>
    (
      await createHousehold(db, 'Home', {
        name: 'Alex',
        lang: 'de',
        level: 'beginner',
        goal: { kind: 'sessions', target: 3 },
      })
    ).profile.id;

  it('adds an own session, accepted at once', async () => {
    const id = await person();
    const s = await addOwnSession(db, id, own);
    expect(await db.plannedSessions.get(s.id)).toMatchObject({
      ...own,
      profileId: id,
      status: 'accepted',
      why: OWN_WHY,
    });
    await expect(addOwnSession(db, 'nobody', own)).rejects.toThrow(/Unknown profile/);
    await expect(addOwnSession(db, id, { ...own, start: '25.11.2026 07:00' })).rejects.toThrow(/YYYY/);
    await expect(addOwnSession(db, id, { ...own, durationMin: 0 })).rejects.toThrow(/whole number/);
    await expect(addOwnSession(db, id, { ...own, activityTypeId: ' ' })).rejects.toThrow(/activity/);
    await expect(
      addOwnSession(db, id, { ...own, workout: { templateId: 'core-round', exerciseIds: [] } }),
    ).rejects.toThrow(/exercises/);
  });

  it('changes activity, time and length in place and says the person changed it', async () => {
    await acceptSessions(db, [session()]);
    await editSession(db, 's1', { activityTypeId: 'jogging', start: '2026-11-24T07:30', durationMin: 30 });
    expect(await db.plannedSessions.get('s1')).toMatchObject({
      activityTypeId: 'jogging',
      start: '2026-11-24T07:30',
      durationMin: 30,
      why: CHANGED_WHY,
      status: 'accepted',
    });
    // Nothing changed: the why line stays.
    await acceptSessions(db, [session({ id: 's2' })]);
    await editSession(db, 's2', { activityTypeId: 'yoga', start: '2026-11-23T18:00', durationMin: 45 });
    expect((await db.plannedSessions.get('s2'))?.why).toEqual({ de: 'x', en: 'x' });
  });

  it('keeps a moved workout and its exercises; another activity drops it', async () => {
    const workout = { templateId: 'core-round', exerciseIds: ['a', 'b'] };
    await acceptSessions(db, [session({ activityTypeId: 'bodyweight-moderate', workout })]);
    const moved = { activityTypeId: 'bodyweight-moderate', start: '2026-11-26T18:00', durationMin: 25 };
    await editSession(db, 's1', { ...moved, workout: { templateId: 'core-round', exerciseIds: ['c'] } });
    expect((await db.plannedSessions.get('s1'))?.workout).toEqual(workout);
    await editSession(db, 's1', { ...moved, activityTypeId: 'jogging' });
    expect((await db.plannedSessions.get('s1'))?.workout).toBeUndefined();
  });

  it('keeps the own-session line when an own session changes', async () => {
    const s = await addOwnSession(db, await person(), own);
    await editSession(db, s.id, { ...own, durationMin: 30 });
    expect((await db.plannedSessions.get(s.id))?.why).toEqual(OWN_WHY);
  });

  it('changes and removes only planned sessions, never done ones', async () => {
    await acceptSessions(db, [session(), session({ id: 's2' })]);
    await completeSession(db, 's1');
    await expect(editSession(db, 's1', { ...own })).rejects.toThrow(/Only planned/);
    await expect(removeSession(db, 's1')).rejects.toThrow(/done session/);
    await expect(editSession(db, 'nope', { ...own })).rejects.toThrow(/Unknown/);
    await expect(removeSession(db, 'nope')).rejects.toThrow(/Unknown/);
    await removeSession(db, 's2');
    expect(await db.plannedSessions.get('s2')).toBeUndefined();
  });
});

describe('what a session is done with (#155)', () => {
  const workout = { templateId: 'short-three', exerciseIds: ['lunge', 'superman', 'push-up'] };
  const suggested = { workout, activityTypeId: 'bodyweight-moderate' };
  const coach = { coachId: 'freeletics-coach', activityTypeId: 'bodyweight-vigorous' };
  const stored = () => db.plannedSessions.get('s1');

  it('switches between a built-in workout and the coach app, keeping time and reason', async () => {
    await acceptSessions(db, [session({ activityTypeId: 'bodyweight-moderate' })]);
    await chooseMeans(db, 's1', coach);
    expect(await stored()).toEqual(session({ status: 'accepted', ...coach }));
    await chooseMeans(db, 's1', suggested);
    expect(await stored()).toEqual(session({ status: 'accepted', ...suggested }));
  });

  it("keeps a programme's slot and needs no mark of its own there", async () => {
    await acceptSessions(db, [session({ activityTypeId: 'bodyweight-vigorous', programmeId: 'prog' })]);
    await chooseMeans(db, 's1', suggested);
    expect(await stored()).toMatchObject({ programmeId: 'prog', workout });
    await chooseMeans(db, 's1', coach);
    expect(await stored()).toEqual(
      session({ status: 'accepted', programmeId: 'prog', activityTypeId: 'bodyweight-vigorous' }),
    );
  });

  it('refuses done sessions, unknown ones and empty workouts', async () => {
    await acceptSessions(db, [session()]);
    await expect(chooseMeans(db, 'nope', coach)).rejects.toThrow(/Unknown/);
    await expect(
      chooseMeans(db, 's1', { ...suggested, workout: { templateId: 't', exerciseIds: [] } }),
    ).rejects.toThrow(ValidationError);
    await setSessionStatus(db, 's1', 'done');
    await expect(chooseMeans(db, 's1', coach)).rejects.toThrow(ValidationError);
  });

  it('forgets the coach app when the person changes the activity, not when they move the session', async () => {
    await acceptSessions(db, [session({ ...coach })]);
    const change = { activityTypeId: coach.activityTypeId, start: '2026-11-24T18:00', durationMin: 45 };
    await editSession(db, 's1', change);
    expect(await stored()).toMatchObject({ coachId: 'freeletics-coach', start: change.start });
    await editSession(db, 's1', { ...change, activityTypeId: 'yoga' });
    expect(await stored()).not.toHaveProperty('coachId');
  });
});
