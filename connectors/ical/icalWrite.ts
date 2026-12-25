import type { Id, IsoDateTime } from '../../core/index.ts';

/**
 * Writes planned sessions as an iCalendar file (RFC 5545, #197) that the person adds to their own calendar. Every
 * entry carries OWN_MARK in its description, and the reader (`parseBusy`) skips those: a calendar that comes back in
 * must not block the plan's own times. The mark is needed besides the UID because calendars may give events new ones.
 */
export const OWN_MARK = '#weekbeat';
const OWN_UID = '@weekbeat';

export interface CalendarEntry {
  /** Stays the same for the same session, so a calendar that knows it can update it. */
  id: Id;
  title: string;
  /** Local time, YYYY-MM-DDTHH:mm. */
  start: IsoDateTime;
  durationMin: number;
  place?: string;
}

/** Whether an event was written by Weekbeat; looks only for the mark and keeps nothing. */
export const isOwnEvent = (uid: unknown, description: unknown): boolean =>
  (typeof uid === 'string' && uid.endsWith(OWN_UID)) ||
  (typeof description === 'string' && description.trimEnd().endsWith(OWN_MARK));

const escape = (text: string) =>
  text
    .replace(/[\\;,]/g, (c) => `\\${c}`)
    .replace(/\r\n|\r|\n/g, '\\n')
    // Other control characters are not allowed in text values.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

/** Lines hold at most 75 bytes; longer ones go on after a line break and a space. Never splits a character. */
function fold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  let out = '';
  let room = 75;
  for (const char of line) {
    const n = size(char);
    if (n > room) {
      out += '\r\n ';
      room = 74;
    }
    out += char;
    room -= n;
  }
  return out;
}

const utc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');

/** The file's text. `remindMin` is how long before the start the calendar reminds; without it there is no alarm. */
export function writeCalendar(entries: readonly CalendarEntry[], opts: { now: Date; remindMin?: number }): string {
  const { now, remindMin } = opts;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Weekbeat//Weekbeat//EN', 'CALSCALE:GREGORIAN'];
  for (const e of entries) {
    // Device time to UTC, so the file needs no time zone table.
    const start = new Date(e.start);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escape(e.id)}${OWN_UID}`,
      `DTSTAMP:${utc(now)}`,
      `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
      `DTSTART:${utc(start)}`,
      `DTEND:${utc(new Date(start.getTime() + e.durationMin * 60_000))}`,
      `SUMMARY:${escape(e.title)}`,
      ...(e.place ? [`LOCATION:${escape(e.place)}`] : []),
      `DESCRIPTION:${OWN_MARK}`,
      ...(remindMin === undefined
        ? []
        : [
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            `DESCRIPTION:${escape(e.title)}`,
            `TRIGGER:-PT${remindMin}M`,
            'END:VALARM',
          ]),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
