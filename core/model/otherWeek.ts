import type { WeekbeatDB } from './db.ts';
import { ValidationError, normalizeWindows } from './repo.ts';
import type { Id, IsoDate, OtherDay, OtherWeek, Profile, TimeWindow, Weekday } from './types.ts';

/**
 * "This week is different" (#230): travel, a late shift, a sick child. The change belongs to one week; the usual times
 * and goals stay as they are and are back the Monday after.
 */

/** What is different in the week that starts on `weekStart`, if anything. */
export const otherWeekOf = (profile: Pick<Profile, 'otherWeeks'>, weekStart: IsoDate): OtherWeek | undefined =>
  profile.otherWeeks?.find((w) => w.week === weekStart);

/** The times the person has in that week: the usual ones, except on the days that are different. */
export function windowsOfWeek(
  profile: Pick<Profile, 'otherWeeks'>,
  usual: readonly TimeWindow[],
  weekStart: IsoDate,
): TimeWindow[] {
  const days = otherWeekOf(profile, weekStart)?.days ?? [];
  return [...usual.filter((w) => !days.some((d) => d.day === w.day)), ...days.flatMap((d) => d.windows)];
}

/** Days of that week away from home and from the usual places. */
export const awayDays = (profile: Pick<Profile, 'otherWeeks'>, weekStart: IsoDate): ReadonlySet<Weekday> =>
  new Set((otherWeekOf(profile, weekStart)?.days ?? []).filter((d) => d.away).map((d) => d.day));

/** Whether a start (HH:mm) still lies in the person's time on a day that is different; always on a usual day. */
export function startsInTime(day: OtherDay | undefined, time: string): boolean {
  return !day || day.windows.some((w) => w.from <= time && time < w.to);
}

/** Saves what is different in a week; nothing different (or `undefined`) brings the usual week back. */
export async function setOtherWeek(
  db: WeekbeatDB,
  id: Id,
  week: IsoDate,
  change: Omit<OtherWeek, 'week'> | undefined,
): Promise<void> {
  const days = (change?.days ?? [])
    .map((d) => ({ ...d, windows: normalizeWindows(d.windows) }))
    .sort((a, b) => a.day - b.day);
  if (days.some((d) => d.windows.some((w) => w.day !== d.day)))
    throw new ValidationError('day', 'Times must be on their day');
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(id);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    const others = (p.otherWeeks ?? []).filter((w) => w.week !== week);
    const next: OtherWeek[] =
      days.length > 0 || change?.lighter
        ? [...others, { week, days, ...(change?.lighter ? { lighter: change.lighter } : {}) }]
        : others;
    next.sort((a, b) => a.week.localeCompare(b.week));
    await db.profiles.update(id, { otherWeeks: next.length > 0 ? next : undefined });
  });
}
