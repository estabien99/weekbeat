import { otherWeekOf } from '../model/otherWeek.ts';
import { gameGoals } from '../model/remix.ts';
import { goalAmount, goalCovers, roundAmount } from '../model/goals.ts';
import { distanceOf } from '../model/merge.ts';
import type { ActivityType, I18nText, Id, IsoDate, LoggedActivity, PlannedSession, Profile } from '../model/types.ts';
import { DAY_MIN, dateOfDay, minuteOfWeek } from './time.ts';
import { WEEKDAYS } from './why.ts';

/**
 * Sessions that keep falling through (issue #65, decided by the owner 30.11.2026): the same activity on the same
 * weekday missed or skipped in `SKIP_MIN_WEEKS` of the last `SKIP_LOOKBACK_WEEKS` weeks. The next proposal then
 * offers another slot first, else a shorter variant (`shortVariant`, one a week), and says so in a note. Product
 * tuning set by the owner, not a training rule.
 *
 * What was left over once the week had reached its goal did not fall through (owner decision 28.12.2026): fifty
 * kilometres by Saturday are fifty kilometres, whatever Sunday's ride would have added. Nor did what a pause kept free.
 */
export const SKIP_LOOKBACK_WEEKS = 4;
export const SKIP_MIN_WEEKS = 2;
/** No session gets shorter than this. */
export const SHORT_VARIANT_MIN = 15;
/** Half the usual length: easier to start, and still a session of its kind (owner decision 28.12.2026). */
export const shortVariant = (durationMin: number): number =>
  Math.min(durationMin, Math.max(SHORT_VARIANT_MIN, Math.round(durationMin / 2)));

/** Moved sessions were rescheduled in time, so they don't count as falling through. */
const FELL_THROUGH = new Set<PlannedSession['status']>(['missed', 'skipped']);

export interface SkipPattern {
  activityTypeId: Id;
  /** 0 = Monday … 6 = Sunday. */
  day: number;
  /** Weeks of the look-back window in which it fell through. */
  weeks: number;
}

/** Whether a week had reached every goal the activity counts toward, by what was logged in it. */
function goalReached(
  profile: Profile,
  activityId: Id,
  week: IsoDate,
  logs: readonly LoggedActivity[],
  byId: ReadonlyMap<Id, ActivityType>,
): boolean {
  const end = dateOfDay(week, 7);
  const own = logs.filter((l) => l.profileId === profile.id && !l.micro && l.start >= week && l.start < end);
  const amounts = own
    .filter((l) => !l.mergedIntoId)
    .map((l) => ({
      activity: byId.get(l.activityTypeId),
      durationMin: l.durationMin,
      distanceKm: distanceOf(own.filter((m) => m.id === l.id || m.mergedIntoId === l.id)),
    }));
  return gameGoals(profile, week).some((goals) => {
    const mine = goals.filter((g) => goalCovers(g, byId.get(activityId)));
    return (
      mine.length > 0 &&
      mine.every(
        (g) =>
          roundAmount(amounts.filter((a) => goalCovers(g, a.activity)).reduce((n, a) => n + goalAmount(g, a), 0)) >=
          g.target,
      )
    );
  });
}

/**
 * Patterns in the `SKIP_LOOKBACK_WEEKS` weeks before `weekStart` (that week not included), most weeks first, then
 * by weekday and activity, so the result is deterministic.
 */
export function skipPatterns(
  sessions: readonly PlannedSession[],
  profile: Profile,
  weekStart: IsoDate,
  logs: readonly LoggedActivity[],
  catalogue: readonly ActivityType[],
): SkipPattern[] {
  const from = -SKIP_LOOKBACK_WEEKS * 7 * DAY_MIN;
  const byId = new Map(catalogue.map((a) => [a.id, a]));
  const weeksOf = new Map<string, Set<number>>();
  for (const s of sessions) {
    if (s.profileId !== profile.id || !FELL_THROUGH.has(s.status)) continue;
    const m = minuteOfWeek(s.start, weekStart);
    if (m < from || m >= 0) continue;
    const date = s.start.slice(0, 10);
    if (profile.pauses?.some((p) => p.from <= date && date <= p.to)) continue;
    const week = Math.floor(m / (7 * DAY_MIN));
    // A week that was different says nothing about the usual ones.
    if (otherWeekOf(profile, dateOfDay(weekStart, week * 7))) continue;
    if (goalReached(profile, s.activityTypeId, dateOfDay(weekStart, week * 7), logs, byId)) continue;
    const day = Math.floor((m - week * 7 * DAY_MIN) / DAY_MIN);
    const key = `${day}|${s.activityTypeId}`;
    weeksOf.set(key, (weeksOf.get(key) ?? new Set()).add(week));
  }
  return [...weeksOf]
    .filter(([, w]) => w.size >= SKIP_MIN_WEEKS)
    .map(([key, w]) => {
      const [day, activityTypeId] = key.split('|') as [string, string];
      return { activityTypeId, day: Number(day), weeks: w.size };
    })
    .sort((a, b) => b.weeks - a.weeks || a.day - b.day || a.activityTypeId.localeCompare(b.activityTypeId));
}

/** "Yoga am Dienstag fiel in 2 der letzten 4 Wochen aus." */
export function skipText(p: SkipPattern, catalogue: readonly ActivityType[]): I18nText {
  const a = catalogue.find((x) => x.id === p.activityTypeId);
  const name = { de: a?.name.de ?? p.activityTypeId, en: a?.name.en ?? p.activityTypeId };
  const day = WEEKDAYS[p.day]!;
  return {
    de: `${name.de} am ${day.de} fiel in ${p.weeks} der letzten ${SKIP_LOOKBACK_WEEKS} Wochen aus.`,
    en: `${name.en} on ${day.en} fell through in ${p.weeks} of the last ${SKIP_LOOKBACK_WEEKS} weeks.`,
  };
}
