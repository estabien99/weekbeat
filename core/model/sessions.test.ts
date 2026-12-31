import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll, parseExportFile } from './db.ts';
import { mergedSessions } from './merge.ts';
import { ValidationError, createHousehold } from './repo.ts';
import {
  CHANGED_WHY,
  MEET_WHY,
  OWN_WHY,
  acceptSessions,
  BOOKED_WHY,
  addOwnSession,
  applyReplan,
  chooseMeans,
  completeSession,
  dropBooked,
  editSession,
  logActivity,
  removeSession,
  saveRounds,
  setSessionLength,
  setSessionStatus,
  setMeet,
  isAppointment,
  takeNow,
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

  it('keeps a session that was moved away when its old slot is accepted again', async () => {
    const slot = session({ id: 'plan:p:2026-11-23T18:00:yoga' });
    await acceptSessions(db, [slot]);
    await editSession(db, slot.id, { activityTypeId: 'yoga', start: '2026-11-20T18:00', durationMin: 45 });
    await acceptSessions(db, [slot]);
    await acceptSessions(db, [slot]);
    const starts = async () => (await db.plannedSessions.orderBy('id').toArray()).map((s) => [s.id, s.start]);
    expect(await starts()).toEqual([
      [slot.id, '2026-11-20T18:00'],
      [`${slot.id}:2`, '2026-11-23T18:00'],
    ]);
    // And once more, when the second one was moved too.
    await editSession(db, `${slot.id}:2`, { activityTypeId: 'yoga', start: '2026-11-21T18:00', durationMin: 45 });
    await acceptSessions(db, [slot]);
    expect((await starts()).map(([, start]) => start)).toEqual([
      '2026-11-20T18:00',
      '2026-11-21T18:00',
      '2026-11-23T18:00',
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
    const ride = await addOwnSession(db, id, { ...own, activityTypeId: 'cycling', effort: 'long' });
    expect(ride.effort).toBe('long');
    await removeSession(db, ride.id);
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

  it('notes who comes along; asked is not yet a date', async () => {
    await acceptSessions(db, [session()]);
    const now = async () => (await db.plannedSessions.get('s1'))!;
    await setMeet(db, 's1', { asked: true, where: ' Tor  2 ' });
    expect((await now()).meet).toEqual({ asked: true, where: 'Tor 2' });
    expect(isAppointment(await now())).toBe(false);
    await setMeet(db, 's1', { with: ' Alex ' });
    expect((await now()).meet).toEqual({ with: 'Alex' });
    expect(isAppointment(await now())).toBe(true);
    // Another time they agreed on keeps the date.
    await editSession(db, 's1', { activityTypeId: 'yoga', start: '2026-11-24T18:00', durationMin: 45 });
    expect((await now()).meet).toEqual({ with: 'Alex' });
    await importAll(db, await exportAll(db));
    expect((await now()).meet).toEqual({ with: 'Alex' });
    await setMeet(db, 's1', { with: 'Alex' }, '2026-11-24T19:15');
    expect((await now()).start).toBe('2026-11-24T19:15');
    await expect(setMeet(db, 's1', {}, '2026-11-24T25:00')).rejects.toMatchObject({ field: 'time' });
    await setMeet(db, 's1', undefined);
    expect(await now()).not.toHaveProperty('meet');
    await setSessionStatus(db, 's1', 'done');
    await expect(setMeet(db, 's1', {})).rejects.toMatchObject({ field: 'session' });
  });

  it('remembers the times a friend can choose from until one is agreed', async () => {
    await acceptSessions(db, [session()]);
    const now = async () => (await db.plannedSessions.get('s1'))!;
    const before = await now();
    const times = [before.start, '2026-11-25T18:00'];
    await setMeet(db, 's1', { asked: true, times });
    expect((await now()).meet).toEqual({ asked: true, times });
    // Asking moves nothing, and the file keeps what was asked.
    expect((await now()).start).toBe(before.start);
    await importAll(db, await exportAll(db));
    expect((await now()).meet).toEqual({ asked: true, times });
    // One time is no choice.
    await setMeet(db, 's1', { asked: true, times: [before.start] });
    expect((await now()).meet).toEqual({ asked: true });
    // Agreed on another day: the session moves there, and the planner's reason for the old day goes.
    await setMeet(db, 's1', { with: 'Alex', times }, '2026-11-25T18:00');
    expect(await now()).toMatchObject({ start: '2026-11-25T18:00', why: MEET_WHY });
    expect((await now()).meet).toEqual({ with: 'Alex' });
  });

  it('brings a session forward, or adds what was picked for right now', async () => {
    await acceptSessions(db, [session()]);
    const why = { de: 'x', en: 'x' };
    const now = { ...session(), id: 'now:1', start: '2026-11-23T10:05', why };
    expect(await takeNow(db, { session: now, moves: { id: 's1' } })).toBe('s1');
    expect(await db.plannedSessions.get('s1')).toMatchObject({ start: '2026-11-23T10:05', status: 'accepted', why });
    expect(await db.plannedSessions.count()).toBe(1);
    expect(await takeNow(db, { session: now })).toBe('now:1');
    expect(await db.plannedSessions.get('now:1')).toMatchObject({ status: 'accepted' });
    await setMeet(db, 's1', { with: 'Alex' });
    await expect(takeNow(db, { session: now, moves: { id: 's1' } })).rejects.toMatchObject({ field: 'session' });
  });

  it('keeps a day of the own plan when it moves; another sport takes it out of the plan', async () => {
    const own = { programmeId: 'own-1', planDay: { name: 'A', note: '4 × 6' } };
    await acceptSessions(db, [session(own)]);
    await editSession(db, 's1', { activityTypeId: 'yoga', start: '2026-11-24T18:00', durationMin: 30 });
    expect(await db.plannedSessions.get('s1')).toMatchObject(own);
    await editSession(db, 's1', { activityTypeId: 'jogging', start: '2026-11-24T18:00', durationMin: 30 });
    const s = await db.plannedSessions.get('s1');
    expect(s).not.toHaveProperty('planDay');
    expect(s).not.toHaveProperty('programmeId');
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

  it('keeps the kind of a ride when it moves, and changes it when the person says so', async () => {
    const ride = { activityTypeId: 'cycling', start: '2026-11-25T18:00', durationMin: 60 };
    const effort = async () => (await db.plannedSessions.get('s1'))?.effort;
    await acceptSessions(db, [session({ ...ride, effort: 'brisk' })]);
    await editSession(db, 's1', { ...ride, start: '2026-11-26T18:00' });
    expect(await effort()).toBe('brisk');
    await editSession(db, 's1', { ...ride, effort: 'easy' });
    expect(await effort()).toBe('easy');
    await editSession(db, 's1', { ...ride, effort: null });
    expect(await effort()).toBeUndefined();
    await editSession(db, 's1', { ...ride, effort: 'long' });
    await editSession(db, 's1', { ...ride, activityTypeId: 'yoga' });
    expect(await effort()).toBeUndefined();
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

  it('keeps the rounds the person counted (#349)', async () => {
    const amrap = { templateId: 'amrap', exerciseIds: ['burpee', 'push-up', 'lunge'], reps: [3, 4, 5] };
    await acceptSessions(db, [session({ activityTypeId: 'amrap' })]);
    await expect(saveRounds(db, 's1', 6)).rejects.toThrow(/no workout/);
    await chooseMeans(db, 's1', { workout: amrap, activityTypeId: 'amrap' });
    await saveRounds(db, 's1', 6);
    expect((await stored())?.workout).toEqual({ ...amrap, rounds: 6 });
    const file = await exportAll(db);
    await importAll(db, parseExportFile(JSON.stringify(file)));
    expect((await stored())?.workout).toEqual({ ...amrap, rounds: 6 });
    await saveRounds(db, 's1', 0);
    expect((await stored())?.workout).toEqual(amrap);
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

describe('booked classes (#203)', () => {
  let db: WeekbeatDB;
  beforeEach(() => {
    db = new WeekbeatDB(`booked-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await db.delete();
  });
  const anna = { name: 'Anna', lang: 'de', level: 'beginner', goal: { kind: 'sessions', target: 3 } } as const;
  const yoga = { activityTypeId: 'yoga', start: '2026-11-26T18:30', durationMin: 60 };
  const booking = { name: ' Yoga Flow ', cancelBy: '2026-11-26T12:30' };

  it('stands where and when it was booked', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    const s = await addOwnSession(db, profile.id, { ...yoga, booking, placeId: 'studio' });
    expect(s).toMatchObject({
      booking: { name: 'Yoga Flow', cancelBy: '2026-11-26T12:30' },
      placeId: 'studio',
      status: 'accepted',
      why: BOOKED_WHY,
    });
    // Saving it unchanged changes nothing; another place does; no longer booked makes it an own session again.
    await editSession(db, s.id, { ...yoga, booking, placeId: 'studio' });
    expect(await db.plannedSessions.get(s.id)).toEqual(s);
    await editSession(db, s.id, { ...yoga, booking: {} });
    const moved = await db.plannedSessions.get(s.id);
    expect(moved!.booking).toEqual({});
    expect(moved).not.toHaveProperty('placeId');
    await editSession(db, s.id, yoga);
    const own = await db.plannedSessions.get(s.id);
    expect(own).not.toHaveProperty('booking');
    expect(own!.why).toEqual(OWN_WHY);
  });

  it('refuses a deadline after the start and a workout of Weekbeat', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    const add = (over: object) => addOwnSession(db, profile.id, { ...yoga, booking, ...over });
    await expect(add({ booking: { cancelBy: '2026-11-26T19:00' } })).rejects.toThrow(/deadline/);
    await expect(add({ booking: { cancelBy: 'noon' } })).rejects.toThrow(/deadline/);
    await expect(add({ workout: { templateId: 't', exerciseIds: ['x'] } })).rejects.toThrow(/own content/);
  });

  it('is cancelled before it starts and missed after, and only a booked one', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    const a = await addOwnSession(db, profile.id, { ...yoga, booking });
    const b = await addOwnSession(db, profile.id, { ...yoga, booking });
    const c = await addOwnSession(db, profile.id, yoga);
    await dropBooked(db, a.id, '2026-11-26T09:00');
    await dropBooked(db, b.id, '2026-11-26T20:00');
    expect((await db.plannedSessions.get(a.id))!.status).toBe('skipped');
    expect((await db.plannedSessions.get(b.id))!.status).toBe('missed');
    await expect(dropBooked(db, a.id, '2026-11-26T09:00')).rejects.toThrow(/booked/);
    await expect(dropBooked(db, c.id, '2026-11-26T09:00')).rejects.toThrow(/booked/);
  });
});
