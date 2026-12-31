import type { WeekbeatDB } from './db.ts';
import { kmAt, validDistance } from './goals.ts';
import { checkIn } from './memberships.ts';
import { collectParts } from './logs.ts';
import { addLog } from './merge.ts';
import { ValidationError } from './repo.ts';
import type {
  Booking,
  I18nText,
  Effort,
  Id,
  IsoDateTime,
  LoggedActivity,
  PlannedSession,
  SessionWorkout,
  Meet,
} from './types.ts';

const newId = (): Id => crypto.randomUUID();
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/**
 * Planned-session operations behind the week view. The planner only proposes; these run when the person taps.
 */

/**
 * Saves proposals the person accepted. Proposal ids are deterministic, so accepting twice changes nothing. The id names
 * the slot; when a session from that slot was moved meanwhile, it keeps the id and its place, and the new one gets the
 * next free id (#324).
 */
export async function acceptSessions(db: WeekbeatDB, sessions: readonly PlannedSession[]): Promise<void> {
  await db.transaction('rw', db.plannedSessions, async () => {
    for (const s of sessions) {
      let id = s.id;
      for (let n = 2; await movedAway(db, id, s.start); n++) id = `${s.id}:${n}`;
      await db.plannedSessions.put({ ...s, id, status: 'accepted' });
    }
  });
}

async function movedAway(db: WeekbeatDB, id: Id, start: string): Promise<boolean> {
  const there = await db.plannedSessions.get(id);
  return there !== undefined && there.start.slice(0, 16) !== start.slice(0, 16);
}

export async function setSessionStatus(
  db: WeekbeatDB,
  id: Id,
  status: Extract<PlannedSession['status'], 'done' | 'missed' | 'skipped' | 'accepted'>,
): Promise<void> {
  const n = await db.plannedSessions.update(id, { status });
  if (n === 0 && !(await db.plannedSessions.get(id))) throw new ValidationError('session', 'Unknown session');
}

/** Changes a planned session's length (e.g. the workout screen's 15/25/40/free picker); whole minutes from 1. */
export async function setSessionLength(db: WeekbeatDB, id: Id, durationMin: number): Promise<void> {
  if (!Number.isInteger(durationMin) || durationMin < 1) {
    throw new ValidationError('durationMin', 'Session length must be a positive whole number of minutes');
  }
  const s = await db.plannedSessions.get(id);
  if (!s) throw new ValidationError('session', 'Unknown session');
  await db.plannedSessions.update(id, { durationMin, ...kmAt(s, durationMin) });
}

/** What a planned session is done with: a built-in workout, a coach app by its connector id, or neither. */
export type SessionMeans = { activityTypeId: Id } & (
  { workout: SessionWorkout } | { coachId: Id } | { workout?: never; coachId?: never }
);

/**
 * Chooses what a planned session is done with (#155), as often as the person likes until it is done. Day, time,
 * length, place and the planner's reason stay; a programme's session keeps its slot either way.
 */
export async function chooseMeans(db: WeekbeatDB, id: Id, means: SessionMeans): Promise<void> {
  const workout = 'workout' in means ? means.workout : undefined;
  if (workout && !workout.run && workout.exerciseIds.length === 0)
    throw new ValidationError('workout', 'A workout needs exercises');
  await db.transaction('rw', db.plannedSessions, async () => {
    const s = await db.plannedSessions.get(id);
    if (!s) throw new ValidationError('session', 'Unknown session');
    if (s.status !== 'accepted') throw new ValidationError('session', 'Only planned sessions can be changed');
    // Dexie removes properties updated to undefined.
    await db.plannedSessions.update(id, {
      activityTypeId: means.activityTypeId,
      workout,
      coachId: 'coachId' in means && !s.programmeId ? means.coachId : undefined,
    });
  });
}

/** Keeps how many rounds the person counted in a session's workout (#349); none is not kept. */
export async function saveRounds(db: WeekbeatDB, id: Id, rounds: number): Promise<void> {
  await db.transaction('rw', db.plannedSessions, async () => {
    const workout = (await db.plannedSessions.get(id))?.workout;
    if (!workout) throw new ValidationError('workout', 'This session has no workout');
    const kept = { ...workout };
    delete kept.rounds;
    if (Number.isInteger(rounds) && rounds > 0) kept.rounds = rounds;
    await db.plannedSessions.update(id, { workout: kept });
  });
}

/** What the person sets when adding or changing a session in the week editor. */
export interface SessionChange {
  activityTypeId: Id;
  /** A built-in workout with its exercises fixed (core/workouts `buildWorkout`); none for a plain activity. */
  workout?: SessionWorkout;
  /** Local date and time, YYYY-MM-DDTHH:mm. */
  start: string;
  durationMin: number;
  /** Which kind of ride it is; null for none, left out when it stays as it is. */
  effort?: Effort | null;
  /** A booked class, and where it is; only a booked class sets the place here. */
  booking?: Booking;
  placeId?: Id;
}

/** Longest name of a friend and longest place to meet. */
export const NAME_MAX = 40;
export const WHERE_MAX = 80;

const short = (s: string | undefined, max: number) => s?.replace(/\s+/g, ' ').trim().slice(0, max).trim() || undefined;

function meetOf(m: Meet): Meet {
  const [name, where] = [short(m.with, NAME_MAX), short(m.where, WHERE_MAX)];
  return {
    ...(m.asked ? { asked: true } : {}),
    ...(m.asked && m.times && m.times.length > 1 ? { times: m.times } : {}),
    ...(name ? { with: name } : {}),
    ...(where ? { where } : {}),
  };
}

/** Somebody else counts on it: a booked class or a date with a friend. Nothing takes it out of the week unasked. */
export const isAppointment = (s: Pick<PlannedSession, 'booking' | 'meet'>): boolean =>
  !!s.booking || (!!s.meet && !s.meet.asked);

/**
 * Notes that a friend was asked or comes along; undefined takes it back. `start` is when they meet: the planner
 * often only picked a part of the day, and of several suggested times one was agreed. Everything else stays.
 */
export async function setMeet(db: WeekbeatDB, id: Id, meet: Meet | undefined, start?: IsoDateTime): Promise<void> {
  if (start !== undefined && !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(start))
    throw new ValidationError('time', 'Start must be YYYY-MM-DDTHH:mm');
  await db.transaction('rw', db.plannedSessions, async () => {
    const s = await db.plannedSessions.get(id);
    if (s?.status !== 'accepted') throw new ValidationError('session', 'Only planned sessions can be changed');
    await db.plannedSessions.update(id, {
      meet: meet && meetOf(meet),
      ...(start !== undefined ? { start } : {}),
      // The planner's reason was for another day.
      ...(start !== undefined && start.slice(0, 10) !== s.start.slice(0, 10) ? { why: MEET_WHY } : {}),
    });
  });
}

/** The "why" line of sessions the person added or changed themselves: no planner reason applies any more. */
export const OWN_WHY: I18nText = { de: 'Deine eigene Einheit', en: 'Your own session' };
export const CHANGED_WHY: I18nText = { de: 'Von dir geändert', en: 'Changed by you' };
export const MEET_WHY: I18nText = { de: 'Verabredet', en: 'A date with a friend' };
export const BOOKED_WHY: I18nText = { de: 'Gebuchter Kurs', en: 'Booked class' };

function validateChange(c: SessionChange): void {
  if (!LOCAL_DATE_TIME.test(c.start)) throw new ValidationError('time', 'Start must be YYYY-MM-DDTHH:mm');
  if (!Number.isInteger(c.durationMin) || c.durationMin < 1) {
    throw new ValidationError('durationMin', 'Session length must be a positive whole number of minutes');
  }
  if (!c.activityTypeId.trim()) throw new ValidationError('activity', 'Choose an activity');
  if (c.workout && c.workout.exerciseIds.length === 0)
    throw new ValidationError('workout', 'A workout needs exercises');
  if (c.booking && c.workout) throw new ValidationError('workout', 'A booked class has its own content');
  const until = c.booking?.cancelBy;
  if (until !== undefined && (!LOCAL_DATE_TIME.test(until) || until > c.start)) {
    throw new ValidationError('cancelBy', 'The deadline must be before the class starts');
  }
}

/** The booking as it is stored: no empty name. */
function bookingOf(c: SessionChange): Booking | undefined {
  if (!c.booking) return undefined;
  const name = c.booking.name?.trim();
  return { ...(name ? { name } : {}), ...(c.booking.cancelBy ? { cancelBy: c.booking.cancelBy } : {}) };
}

/** Adds a session the person planned themselves on any day; it is accepted at once and counts like any other. */
export async function addOwnSession(
  db: WeekbeatDB,
  profileId: Id,
  c: SessionChange & { meet?: Meet },
): Promise<PlannedSession> {
  validateChange(c);
  const booking = bookingOf(c);
  return db.transaction('rw', db.profiles, db.plannedSessions, async () => {
    if (!(await db.profiles.get(profileId))) throw new ValidationError('profile', 'Unknown profile');
    const session: PlannedSession = {
      id: newId(),
      profileId,
      activityTypeId: c.activityTypeId,
      start: c.start,
      durationMin: c.durationMin,
      why: booking ? BOOKED_WHY : c.meet ? MEET_WHY : OWN_WHY,
      status: 'accepted',
      ...(c.workout ? { workout: c.workout } : {}),
      ...(c.effort && !booking ? { effort: c.effort } : {}),
      ...(c.meet ? { meet: meetOf(c.meet) } : {}),
      ...(booking ? { booking, ...(c.placeId ? { placeId: c.placeId } : {}) } : {}),
    };
    await db.plannedSessions.add(session);
    return session;
  });
}

/**
 * Changes an accepted (not yet done) session's activity or workout, time and length in place. A new activity
 * without a workout drops the old workout; the planner's reason no longer fits, so the "why" line says the person
 * changed it. The same workout keeps its exercises.
 */
export async function editSession(db: WeekbeatDB, id: Id, c: SessionChange): Promise<void> {
  validateChange(c);
  const booking = bookingOf(c);
  await db.transaction('rw', db.plannedSessions, async () => {
    const s = await db.plannedSessions.get(id);
    if (!s) throw new ValidationError('session', 'Unknown session');
    if (s.status !== 'accepted') throw new ValidationError('session', 'Only planned sessions can be changed');
    // A ride stays the easy or the long one when it moves; another activity is neither, unless the person says so.
    const kept = c.effort === undefined && s.activityTypeId === c.activityTypeId ? s.effort : c.effort;
    const effort = booking ? undefined : (kept ?? undefined);
    const same =
      s.activityTypeId === c.activityTypeId &&
      s.workout?.templateId === c.workout?.templateId &&
      s.start === c.start &&
      s.durationMin === c.durationMin &&
      s.effort === effort &&
      !s.booking === !booking &&
      s.booking?.name === booking?.name &&
      s.booking?.cancelBy === booking?.cancelBy &&
      (!booking || s.placeId === c.placeId);
    if (same) return;
    const sameDay =
      s.activityTypeId === c.activityTypeId && s.workout?.templateId === c.workout?.templateId && !booking;
    // Dexie removes properties updated to undefined.
    await db.plannedSessions.update(id, {
      activityTypeId: c.activityTypeId,
      workout: c.workout ? (s.workout?.templateId === c.workout.templateId ? s.workout : c.workout) : undefined,
      start: c.start,
      durationMin: c.durationMin,
      // The kilometres follow the length, and go with the activity they were for.
      distanceKm: s.activityTypeId === c.activityTypeId ? kmAt(s, c.durationMin).distanceKm : undefined,
      // Another sport or workout is no longer that day of the plan, and none of its sessions.
      ...(s.planDay && !sameDay ? { planDay: undefined, programmeId: undefined } : {}),
      effort,
      coachId: c.workout || s.activityTypeId !== c.activityTypeId ? undefined : s.coachId,
      booking,
      // A booked class is where it was booked; other sessions keep their place.
      ...(booking ? { placeId: c.placeId } : {}),
      why: booking ? BOOKED_WHY : s.why.de === OWN_WHY.de || s.booking ? OWN_WHY : CHANGED_WHY,
    });
  });
}

/**
 * Deletes a planned session the person no longer wants. A done session stays (its log counts), and so does any
 * session a log belongs to; correct the log instead.
 */
export async function removeSession(db: WeekbeatDB, id: Id): Promise<void> {
  await db.transaction('rw', db.plannedSessions, db.loggedActivities, async () => {
    const s = await db.plannedSessions.get(id);
    if (!s) throw new ValidationError('session', 'Unknown session');
    const logged = await db.loggedActivities.where('plannedSessionId').equals(id).count();
    if (s.status === 'done' || logged > 0) throw new ValidationError('session', 'A done session cannot be removed');
    await db.plannedSessions.delete(id);
  });
}

/**
 * Marks a session done and logs it, so the game and later weeks can count it (game state is derived from logs). A
 * session at a place is logged as a visit (a check-in), so it counts toward check-in limits and the value meter
 * too; other sessions are logged as `manual`. Marking it done twice logs it once. `actual` is what really happened when
 * it differs from the plan (#198): the log gets it, the plan stays.
 */
export async function completeSession(
  db: WeekbeatDB,
  id: Id,
  actual: { start?: string; durationMin?: number } = {},
): Promise<void> {
  if (actual.start !== undefined && !LOCAL_DATE_TIME.test(actual.start)) {
    throw new ValidationError('time', 'Start must be YYYY-MM-DDTHH:mm');
  }
  if (actual.durationMin !== undefined && (!Number.isInteger(actual.durationMin) || actual.durationMin < 1)) {
    throw new ValidationError('durationMin', 'Session length must be a positive whole number of minutes');
  }
  const s = await db.plannedSessions.get(id);
  if (!s) throw new ValidationError('session', 'Unknown session');
  const start = actual.start ?? s.start.slice(0, 16);
  const durationMin = actual.durationMin ?? s.durationMin;
  // Done as planned: the planned kilometres too. After another length they are not known.
  const distanceKm = durationMin === s.durationMin ? s.distanceKm : undefined;
  const logged = await db.loggedActivities.where('plannedSessionId').equals(id).count();
  if (logged > 0) {
    await setSessionStatus(db, id, 'done');
    return;
  }
  if (!s.placeId || !(await db.places.get(s.placeId))) {
    await db.transaction('rw', db.plannedSessions, db.loggedActivities, async () => {
      await db.plannedSessions.update(id, { status: 'done' });
      await addLog(db, {
        id: newId(),
        profileId: s.profileId,
        activityTypeId: s.activityTypeId,
        start,
        durationMin,
        ...(distanceKm !== undefined ? { distanceKm } : {}),
        source: 'manual',
        plannedSessionId: s.id,
      });
      await collectParts(db, s.profileId, start.slice(0, 10));
    });
    return;
  }
  await checkIn(db, {
    profileId: s.profileId,
    placeId: s.placeId,
    activityTypeId: s.activityTypeId,
    start,
    durationMin,
    plannedSessionId: s.id,
  });
  await db.transaction('rw', db.plannedSessions, db.loggedActivities, () =>
    collectParts(db, s.profileId, start.slice(0, 10)),
  );
  if (distanceKm !== undefined) {
    await db.loggedActivities.where('plannedSessionId').equals(id).modify({ distanceKm });
  }
}

/**
 * A booked class the person cancelled (`skipped`) or, once it has started, did not get to (`missed`). There is nothing
 * to move, so no offers; the time is free again.
 */
export async function dropBooked(db: WeekbeatDB, id: Id, now: string): Promise<void> {
  const s = await db.plannedSessions.get(id);
  if (!s?.booking || s.status !== 'accepted') throw new ValidationError('session', 'Not an open booked class');
  await setSessionStatus(db, id, s.start > now ? 'skipped' : 'missed');
}

/**
 * Applies the replan offer the person picked: the original session becomes `missed` (it did not happen) or
 * `moved` (it was moved before it was due); a new slot or fallback is saved as accepted. Letting it go keeps a
 * missed session missed and marks a not-yet-due one as skipped.
 */
export async function applyReplan(
  db: WeekbeatDB,
  offer: { replaces: Id; session?: PlannedSession },
  reason: 'missed' | 'moved',
): Promise<void> {
  await db.transaction('rw', db.plannedSessions, async () => {
    const original = await db.plannedSessions.get(offer.replaces);
    if (!original) throw new ValidationError('session', 'Unknown session');
    const status = offer.session ? reason : reason === 'missed' ? 'missed' : 'skipped';
    await db.plannedSessions.update(original.id, { status });
    if (offer.session) await db.plannedSessions.put({ ...offer.session, status: 'accepted' });
  });
}

/**
 * The person has time now and picked something (#230): a planned session is brought forward as it is, anything else is
 * added. Returns the id of the session, which is today's from here on.
 */
export async function takeNow(db: WeekbeatDB, offer: { session: PlannedSession; moves?: { id: Id } }): Promise<Id> {
  const { session, moves } = offer;
  return db.transaction('rw', db.plannedSessions, async () => {
    if (!moves) {
      await db.plannedSessions.put({ ...session, status: 'accepted' });
      return session.id;
    }
    const s = await db.plannedSessions.get(moves.id);
    if (s?.status !== 'accepted' || isAppointment(s))
      throw new ValidationError('session', 'Only planned sessions can be brought forward');
    const { start, durationMin, distanceKm, why } = session;
    await db.plannedSessions.update(s.id, { start, durationMin, distanceKm, why });
    return s.id;
  });
}

export interface NewManualLog {
  profileId: Id;
  activityTypeId: Id;
  start: string;
  durationMin: number;
  distanceKm?: number;
}

/**
 * Logs an activity that was not planned and has no place (a walk, a bike ride to work). It is a `manual` log, so it
 * merges with a log of the same session from another source and counts like any other.
 */
export async function logActivity(db: WeekbeatDB, l: NewManualLog): Promise<LoggedActivity> {
  if (!LOCAL_DATE_TIME.test(l.start)) throw new ValidationError('time', 'Start must be YYYY-MM-DDTHH:mm');
  if (!Number.isInteger(l.durationMin) || l.durationMin < 1) {
    throw new ValidationError('sessionMin', 'Duration must be a positive whole number of minutes');
  }
  if (!validDistance(l.distanceKm)) throw new ValidationError('distanceKm', 'Distance must be above 0 km');
  if (!l.activityTypeId.trim()) throw new ValidationError('activity', 'Choose an activity');
  return db.transaction('rw', db.profiles, db.loggedActivities, async () => {
    if (!(await db.profiles.get(l.profileId))) throw new ValidationError('profile', 'Unknown profile');
    return addLog(db, { id: newId(), source: 'manual', ...l });
  });
}
