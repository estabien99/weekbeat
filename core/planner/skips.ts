import type { ActivityType, I18nText, Id, IsoDate, PlannedSession } from '../model/types.ts';
import { DAY_MIN, minuteOfWeek } from './time.ts';
import { WEEKDAYS } from './why.ts';

/**
 * Sessions that keep falling through (issue #65, decided by the owner 30.11.2026): the same activity on the same
 * weekday missed or skipped in `SKIP_MIN_WEEKS` of the last `SKIP_LOOKBACK_WEEKS` weeks. The next proposal then
 * offers another slot first, else a shorter variant (`SHORT_VARIANT_MIN`), and says so in a note. Product tuning
 * set by the owner, not a training rule.
 */
export const SKIP_LOOKBACK_WEEKS = 4;
export const SKIP_MIN_WEEKS = 2;
export const SHORT_VARIANT_MIN = 15;

/** Moved sessions were rescheduled in time, so they don't count as falling through. */
const FELL_THROUGH = new Set<PlannedSession['status']>(['missed', 'skipped']);

export interface SkipPattern {
  activityTypeId: Id;
  /** 0 = Monday … 6 = Sunday. */
  day: number;
  /** Weeks of the look-back window in which it fell through. */
  weeks: number;
}

/**
 * Patterns in the `SKIP_LOOKBACK_WEEKS` weeks before `weekStart` (that week not included), most weeks first, then
 * by weekday and activity, so the result is deterministic.
 */
export function skipPatterns(sessions: readonly PlannedSession[], profileId: Id, weekStart: IsoDate): SkipPattern[] {
  const from = -SKIP_LOOKBACK_WEEKS * 7 * DAY_MIN;
  const weeksOf = new Map<string, Set<number>>();
  for (const s of sessions) {
    if (s.profileId !== profileId || !FELL_THROUGH.has(s.status)) continue;
    const m = minuteOfWeek(s.start, weekStart);
    if (m < from || m >= 0) continue;
    const week = Math.floor(m / (7 * DAY_MIN));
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
