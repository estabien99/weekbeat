import { toIsoDate } from '../week.ts';
import type { WeekbeatDB } from './db.ts';
import { ValidationError } from './repo.ts';
import { BREAK_DAYS, restartWeeks, withSmaller, type LighterWeek } from './restart.ts';
import type { Id, IsoDate, Profile } from './types.ts';

/**
 * Sick mode (#388): the plan rests with no end until the person feels well, then it comes back step by step. The same
 * rest for everyone; nothing here asks about symptoms or judges them. Rules: `sick-rest`, `sick-return`.
 */

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/** The way back: the first day that may hold a session again, and the weeks that hold less than usual. */
export interface SickReturn {
  first: IsoDate;
  weeks: LighterWeek[];
}

/**
 * The way back for somebody who feels well since `wellSince`, after `restDays` more days of rest. A short illness makes
 * the first week smaller, a longer one counts like any longer break.
 */
export function sickReturn(
  profile: Pick<Profile, 'sickSince'>,
  today: IsoDate,
  wellSince: IsoDate,
  restDays: number,
): SickReturn {
  const since = profile.sickSince ?? today;
  const ready = addDays(wellSince > since ? wellSince : since, restDays);
  const first = ready > today ? ready : today;
  const weeks = restartWeeks(first);
  return { first, weeks: addDays(since, BREAK_DAYS) <= first ? weeks : weeks.filter((w) => w.lighter === true) };
}

/** The fields to change when the sick mode ends: its days stay as a pause without a reason. */
export function sickEnded(profile: Profile, today: IsoDate, back?: SickReturn): Partial<Profile> {
  const since = profile.sickSince;
  if (!since) return {};
  const until = addDays(back?.first ?? today, -1);
  const pauses = [...(profile.pauses ?? []), ...(until >= since ? [{ from: since, to: until }] : [])];
  // A longer pause that was set before goes on.
  const longer = !!profile.pausedUntil && profile.pausedUntil >= until;
  return {
    sickSince: undefined,
    pauses,
    ...(until >= today && !longer ? { pausedUntil: until } : {}),
    ...(back ? { otherWeeks: withSmaller(profile, back.weeks) } : {}),
  };
}

async function patch(db: WeekbeatDB, id: Id, f: (p: Profile) => Partial<Profile>): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const profile = await db.profiles.get(id);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    await db.profiles.update(id, f(profile));
  });
}

export const startSick = (db: WeekbeatDB, id: Id, today: IsoDate) =>
  patch(db, id, (p) => ({ sickSince: p.sickSince ?? today }));
/** Tapped by mistake: nothing of it stays. */
export const undoSick = (db: WeekbeatDB, id: Id) => patch(db, id, () => ({ sickSince: undefined }));
/** Feeling well again, with the suggested way back or, without one, straight back to the plan as it was. */
export const endSick = (db: WeekbeatDB, id: Id, today: IsoDate, back?: SickReturn) =>
  patch(db, id, (p) => sickEnded(p, today, back));
