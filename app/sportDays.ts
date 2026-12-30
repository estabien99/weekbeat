import {
  addOwnSession,
  removeSession,
  saveActivityMix,
  startOn,
  takeNow,
  timeNow,
  toIsoDate,
  weekOf,
  type ActivityType,
  type Id,
  type IsoDate,
  type NowOffer,
  type Profile,
} from '../core/index.ts';
import { db } from './db.ts';
import { loadPlanInput } from './planInput.ts';
import { plugSport, type SportAmount } from './sport.ts';

/** Longer than any usual session, so the person's own length decides. */
const ROOM_MIN = 180;
/** Length of a session the planner has no place or length for, unless the person set one. */
const OWN_MIN = 30;

/** Where a sport would stand on a day the person picked (#288). */
export interface SportDay {
  on: IsoDate;
  /** HH:mm */
  time: string;
  durationMin: number;
  /** The weekly goal is reached with what is planned already: this one comes on top. */
  goalMet: boolean;
  /** What the planner found; without it the session stands there as one of the person's own. */
  offer?: NowOffer;
}

/** A time and length for the sport on that day, whatever the usual times are: they only steer the automatic plan. */
export async function sportDay(profile: Profile, activityTypeId: Id, on: IsoDate, now: string): Promise<SportDay> {
  const input = await loadPlanInput(toIsoDate(weekOf(new Date(`${on}T12:00`))[0]!), now);
  const time = startOn(input, { profileId: profile.id, date: on, now });
  const { offers, goalMet } = timeNow(input, {
    profileId: profile.id,
    now: `${on}T${time}`,
    minutes: ROOM_MIN,
    plan: true,
    activityTypeId,
  });
  const offer = offers[0];
  return offer
    ? { on, time: offer.session.start.slice(11, 16), durationMin: offer.session.durationMin, goalMet, offer }
    : { on, time, durationMin: profile.preferredSessionMin ?? OWN_MIN, goalMet };
}

/** Puts a sport on the stage and on the picked days, all or nothing; undo leaves everything as it was. */
export async function plugSportOn(
  activity: ActivityType,
  amount: SportAmount,
  profile: Profile,
  days: readonly SportDay[],
): Promise<{ pad: string; undo: () => Promise<void> }> {
  return db.transaction('rw', db.profiles, db.plannedSessions, async () => {
    const before = (await db.profiles.get(profile.id))!;
    const pad = await plugSport(activity, amount, before);
    const added: Id[] = [];
    for (const d of days)
      added.push(
        d.offer
          ? await takeNow(db, d.offer)
          : (
              await addOwnSession(db, profile.id, {
                activityTypeId: activity.id,
                start: `${d.on}T${d.time}`,
                durationMin: d.durationMin,
              })
            ).id,
      );
    const undo = () =>
      db.transaction('rw', db.profiles, db.plannedSessions, db.loggedActivities, async () => {
        for (const id of added) await removeSession(db, id);
        await db.profiles.update(profile.id, { hobbies: before.hobbies });
        await saveActivityMix(db, profile.id, {
          activityMix: before.activityMix ?? [],
          ridesInDark: before.ridesInDark ?? false,
        });
      });
    return { pad, undo };
  });
}
