import type { ConnectorState, Id } from '../core/index.ts';
import { ICAL_ID, ICAL_SOURCE, parseBusy } from '../connectors/ical/ical.ts';
import { db } from './db.ts';

/**
 * The iCal calendar in the app (#124): each person imports their own calendar as an .ics file or pasted text. Only
 * busy times (start and end) are kept, in that person's availability, where the planner treats them as hard
 * constraints. Nothing leaves the device. A new import replaces the person's earlier calendar times.
 */

/** How far ahead an import reaches: this week and the next twelve. */
export const WEEKS_AHEAD = 13;

export const calendarStateId = (profileId: Id) => `${ICAL_ID}:${profileId}`;

/** Monday 00:00 local time of the week containing `now`. */
export function weekStartOf(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export interface CalendarImport {
  blocks: number;
  until: string;
  truncated: boolean;
}

/** Reads the calendar text and stores its busy times for the person; throws IcalError when it can't be read. */
export async function importCalendar(profileId: Id, text: string, now: Date): Promise<CalendarImport> {
  const from = weekStartOf(now);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + WEEKS_AHEAD * 7);
  const { busy, truncated } = await parseBusy(text, from, to);
  const blocks = busy.map((b) => ({ ...b, source: ICAL_SOURCE }));
  const until = to.toISOString();
  await db.transaction('rw', db.availability, db.connectors, async () => {
    const rows = await db.availability.where('profileId').equals(profileId).toArray();
    const [first, ...rest] = rows;
    for (const row of rest) {
      await db.availability.update(row.id, { busy: row.busy.filter((b) => b.source !== ICAL_SOURCE) });
    }
    if (first) {
      await db.availability.update(first.id, {
        busy: [...first.busy.filter((b) => b.source !== ICAL_SOURCE), ...blocks],
      });
    } else {
      await db.availability.add({ id: crypto.randomUUID(), profileId, windows: [], busy: blocks });
    }
    const state: ConnectorState = {
      id: calendarStateId(profileId),
      profileId,
      enabledAt: (await db.connectors.get(calendarStateId(profileId)))?.enabledAt ?? now.toISOString(),
      importedAt: now.toISOString(),
      until,
    };
    await db.connectors.put(state);
  });
  return { blocks: blocks.length, until, truncated };
}

/** Removes the person's calendar times and the import record. */
export async function removeCalendar(profileId: Id): Promise<void> {
  await db.transaction('rw', db.availability, db.connectors, async () => {
    const rows = await db.availability.where('profileId').equals(profileId).toArray();
    for (const row of rows) {
      await db.availability.update(row.id, { busy: row.busy.filter((b) => b.source !== ICAL_SOURCE) });
    }
    await db.connectors.delete(calendarStateId(profileId));
  });
}

export interface CalendarStatus {
  /** Absent after a restore: the export holds the busy times but no record of the import. */
  state?: ConnectorState;
  blocks: number;
  /** End of the last busy time; absent without one. */
  lastEnd?: string;
}

/** The person's calendar times, imported here or restored from an export; null when none. */
export async function calendarStatus(profileId: Id): Promise<CalendarStatus | null> {
  const state = await db.connectors.get(calendarStateId(profileId));
  const rows = await db.availability.where('profileId').equals(profileId).toArray();
  const ends = rows
    .flatMap((r) => r.busy)
    .filter((b) => b.source === ICAL_SOURCE)
    .map((b) => b.end)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  if (!state && ends.length === 0) return null;
  const lastEnd = ends.at(-1);
  return { ...(state ? { state } : {}), blocks: ends.length, ...(lastEnd ? { lastEnd } : {}) };
}
