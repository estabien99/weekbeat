import {
  addOwnSession,
  removeSession,
  isPaused,
  saveActivityMix,
  startsOn,
  takeNow,
  timeNow,
  toIsoDate,
  weekOf,
  type ActivityType,
  type Id,
  type IsoDate,
  type NowOffer,
  type PlanInput,
  type Profile,
} from '../core/index.ts';
import { db } from './db.ts';
import { loadPlanInput } from './planInput.ts';
import type { PlannedWorkout } from './planTurn.ts';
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
  /** The workout of a plan over a few weeks (#351): it takes the place of what the planner put there. */
  plan?: PlannedWorkout;
}

/** A time and length for the sport on that day, whatever the usual times are: they only steer the automatic plan. */
export async function sportDay(profile: Profile, activityTypeId: Id, on: IsoDate, now: string): Promise<SportDay> {
  return findTime(
    await loadPlanInput(toIsoDate(weekOf(new Date(`${on}T12:00`))[0]!), now),
    profile,
    activityTypeId,
    on,
    now,
  );
}

/** The same in a week that is loaded already. */
export function findTime(input: PlanInput, profile: Profile, activityTypeId: Id, on: IsoDate, now: string): SportDay {
  const times = startsOn(input, { profileId: profile.id, date: on, now });
  const found = times.map((time) =>
    timeNow(input, { profileId: profile.id, now: `${on}T${time}`, minutes: ROOM_MIN, plan: true, activityTypeId }),
  );
  const [time, { goalMet }] = [times[0]!, found[0]!];
  const offer = found.find((f) => f.offers.length > 0)?.offers[0];
  return offer
    ? { on, time: offer.session.start.slice(11, 16), durationMin: offer.session.durationMin, goalMet, offer }
    : { on, time, durationMin: profile.preferredSessionMin ?? OWN_MIN, goalMet };
}

/**
 * The first of the coming days that is free and suits the sport (#332), so that what is plugged in ends in the week.
 * Nothing when the sport stands in one of them already, or when none suits.
 */
export async function suggestSportDay(
  profile: Profile,
  activityTypeId: Id,
  days: readonly IsoDate[],
  now: string,
): Promise<SportDay | undefined> {
  const between = [
    [profile.id, days[0]!],
    [profile.id, `${days.at(-1)!}T99`],
  ] as const;
  const [planned, logs] = await Promise.all([
    db.plannedSessions
      .where('[profileId+start]')
      .between(...between)
      .toArray(),
    db.loggedActivities
      .where('[profileId+start]')
      .between(...between)
      .toArray(),
  ]);
  const there = planned.filter((s) => s.status === 'accepted' || s.status === 'done');
  if (there.some((s) => s.activityTypeId === activityTypeId && s.start >= now.slice(0, 10))) return undefined;
  const taken = new Set([...there, ...logs.filter((l) => !l.micro)].map((s) => s.start.slice(0, 10)));
  for (const on of days) {
    if (taken.has(on) || profile.restDays?.includes(on) || isPaused(profile, on)) continue;
    const day = await sportDay(profile, activityTypeId, on, now);
    if (day.offer) return day;
  }
  return undefined;
}

/** Puts sessions on their days and returns them; they stand in the week from now on. */
export async function putSessions(profileId: Id, activityTypeId: Id, days: readonly SportDay[]): Promise<Id[]> {
  const added: Id[] = [];
  for (const d of days) {
    const { offer, plan } = d;
    // A plan brings a session of its own; none that stands there already moves for it.
    const own = plan && {
      activityTypeId: plan.activityTypeId,
      workout: plan.workout,
      durationMin: plan.minutes,
      why: plan.why,
    };
    added.push(
      offer && !(own && offer.moves)
        ? await takeNow(db, own ? { session: { ...offer.session, ...own } } : offer)
        : (
            await addOwnSession(db, profileId, {
              activityTypeId: plan?.activityTypeId ?? activityTypeId,
              start: `${d.on}T${d.time}`,
              durationMin: d.durationMin,
              ...(plan ? { workout: plan.workout } : {}),
            })
          ).id,
    );
  }
  return added;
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
    const added = await putSessions(profile.id, activity.id, days);
    const undo = () =>
      db.transaction('rw', db.profiles, db.plannedSessions, db.loggedActivities, async () => {
        for (const id of added) await removeSession(db, id);
        await db.profiles.update(profile.id, { hobbies: before.hobbies, hobbyHistory: before.hobbyHistory });
        await saveActivityMix(db, profile.id, {
          activityMix: before.activityMix ?? [],
          ridesInDark: before.ridesInDark ?? false,
        });
      });
    return { pad, undo };
  });
}
