import { otherWeekOf, startsInTime } from '../model/otherWeek.ts';
import { isPaused } from '../model/health.ts';
import type { ActivityType, FixedDate, PlannedSession, Profile } from '../model/types.ts';
import { DAY_MIN, dateOfDay, dayIndexOf, hhmmToMin, isoAt, minuteOfWeek } from './time.ts';
import type { PlanInput } from './types.ts';
import { type ProfileWeek, occupied } from './week.ts';

/** A calendar entry this long that covers a fixed date is a trip or a day off, not the training itself. */
const AWAY_MIN = 8 * 60;

const idOf = (f: FixedDate, date: string) => `fixed:${f.id}:${date}`;

/**
 * The person's fixed dates of the week (team training, a booked course; owner decision 28.12.2026), as they are:
 * no scoring, no goal, whatever free times say. Not the ones that are over, on a paused or rest day, when the person has no time or is away that week, during a trip in
 * the calendar, overlapping something planned, or already answered this week (accepted, moved or let go).
 */
export function fixedSessions(
  week: ProfileWeek,
  input: PlanInput,
): { session: PlannedSession; activity: ActivityType; start: number }[] {
  const { profile } = week;
  return [...(profile.fixedDates ?? [])]
    .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time) || a.id.localeCompare(b.id))
    .flatMap((f) => {
      const activity = input.catalogue.find((a) => a.id === f.activityTypeId);
      const start = (f.day - 1) * DAY_MIN + hhmmToMin(f.time);
      const end = start + f.durationMin;
      const date = dateOfDay(input.weekStart, dayIndexOf(start));
      const id = idOf(f, date);
      // On a day that is different it only stays if there is still time for it at home.
      const other = otherWeekOf(profile, input.weekStart)?.days.find((d) => d.day === f.day);
      if (other?.away || !startsInTime(other, f.time)) return [];
      if (!activity || !open(profile, date) || input.anchors.some((s) => s.id === id)) return [];
      if (input.notBefore !== undefined && start < minuteOfWeek(input.notBefore, input.weekStart)) return [];
      const covers = (b: { start: number; end: number }) => b.start < end && start < b.end;
      if (week.busy.some((b) => covers(b) && b.end - b.start >= AWAY_MIN)) return [];
      if (week.done.some((d) => covers(occupied(d)))) return [];
      const session: PlannedSession = {
        id,
        profileId: profile.id,
        activityTypeId: f.activityTypeId,
        start: isoAt(input.weekStart, start),
        durationMin: f.durationMin,
        why: { de: 'Dein fester Termin.', en: 'Your fixed date.' },
        status: 'proposed',
        ...(f.with ? { meet: { with: f.with } } : {}),
      };
      return [{ session, activity, start }];
    });
}

const open = (profile: Profile, date: string) => !isPaused(profile, date) && !profile.restDays?.includes(date);
