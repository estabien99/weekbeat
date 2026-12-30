import { type Lang, type PlannedSnack, type SnackPart } from '../core/index.ts';
import type { CalendarEntry } from '../connectors/ical/icalWrite.ts';
import { snackName } from './snackName.ts';

/** A break has no time of its own, a calendar entry needs one; the person can move it there. */
const AT: Record<SnackPart | 'any', string> = { morning: '10:00', noon: '12:30', evening: '18:00', any: '15:00' };
const MINUTES = 5;

/** The short breaks and exercises still to come up to `last`, for the calendar file (#288). */
export function snackEntries(
  snacks: readonly PlannedSnack[],
  profileId: string,
  range: { from: string; last: string; nowIso: string },
  lang: Lang,
): CalendarEntry[] {
  return snacks
    .filter((s) => s.profileId === profileId && s.on >= range.from && s.on <= range.last)
    .map((s) => ({
      id: s.id,
      title: snackName(s, lang),
      start: `${s.on}T${AT[s.part ?? 'any']}`,
      durationMin: MINUTES,
    }))
    .filter((e) => e.title && e.start > range.nowIso)
    .sort((a, b) => a.start.localeCompare(b.start));
}
