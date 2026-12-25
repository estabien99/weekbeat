import type { Availability, IsoDateTime } from '../../core/index.ts';
import { isOwnEvent } from './icalWrite.ts';
import type { Connector, SyncContext, SyncResult } from '../types.ts';

/**
 * iCal calendar (issue #124, concept doc → "Connectors": Calendar (any), availability, private iCal link,
 * read-only, 0.2). Reads iCalendar data (RFC 5545, https://www.rfc-editor.org/rfc/rfc5545) and turns it into busy
 * blocks; the planner treats them as hard constraints (no overlap with calendar events).
 *
 * Owner decisions 07.12.2026: parse in the app with a small parser (ical.js, MPL-2.0, loaded on demand); ways in are
 * an .ics file or pasted iCal text. No proxy or Worker: a link fetch is a later, separate decision.
 *
 * Privacy: calendar data is personal. Only the start and end of each busy block leave this module: titles, places,
 * attendees and descriptions are never read into the app's data (a description is only checked for Weekbeat's own mark).
 * Nothing is sent anywhere.
 */
export const ICAL_ID = 'ical';

/** The source tag of busy blocks this connector delivers (`Availability.busy[].source`). */
export const ICAL_SOURCE = 'ical';

/** Largest iCal text the app reads (a calendar with years of history is a few MB). */
export const MAX_TEXT_CHARS = 10_000_000;
/** Recurrence steps per event before it stops (guards against e.g. FREQ=SECONDLY). */
export const MAX_STEPS_PER_EVENT = 20_000;
/** Busy blocks per import at most; later ones are dropped and the result says so. */
export const MAX_BLOCKS = 5_000;

export interface BusyBlock {
  start: IsoDateTime;
  end: IsoDateTime;
}

export interface ParsedCalendar {
  /** Busy blocks in the range, UTC, sorted, overlapping ones merged. */
  busy: BusyBlock[];
  /** Events (series count once) in the file that were read. */
  events: number;
  /** True when a limit stopped the reading early. */
  truncated: boolean;
}

export class IcalError extends Error {
  constructor(
    public readonly reason: 'too-large' | 'not-ical',
    message: string,
  ) {
    super(message);
    this.name = 'IcalError';
  }
}

type IcalModule = typeof import('ical.js').default;
type IcalTime = InstanceType<IcalModule['Time']>;
type IcalEvent = InstanceType<IcalModule['Event']>;
type IcalComponent = InstanceType<IcalModule['Component']>;

let loaded: Promise<IcalModule> | undefined;
/** ical.js is loaded only when someone imports a calendar, so the app's first load stays small. */
function loadIcal(): Promise<IcalModule> {
  loaded ??= import('ical.js').then((m) => m.default);
  return loaded;
}

/**
 * Wall-clock time in an IANA zone → UTC milliseconds, for a TZID the file names without a VTIMEZONE block
 * (ical.js reads such times as floating). Returns undefined when the zone is not an IANA name.
 */
export function zonedToUtc(
  wall: { year: number; month: number; day: number; hour: number; minute: number; second: number },
  tzid: string,
): number | undefined {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tzid,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    return undefined;
  }
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0, p.second ?? 0) - t;
  };
  // Two passes settle the offset around a DST change; a wall time in the spring gap lands an hour later.
  const first = asUtc - offsetAt(asUtc);
  return asUtc - offsetAt(first);
}

/** An ical.js time as UTC milliseconds: zoned and UTC times exactly, floating and all-day times in device time. */
function toMs(time: IcalTime, tzid: string | undefined): number {
  const floating = !time.zone || time.zone.tzid === 'floating';
  if (floating && !time.isDate && tzid) {
    const ms = zonedToUtc(time, tzid);
    if (ms !== undefined) return ms;
  }
  return time.toJSDate().getTime();
}

const tzidOf = (component: IcalComponent, name: string): string | undefined => {
  const value: unknown = component.getFirstProperty(name)?.getParameter('tzid');
  return typeof value === 'string' ? value : undefined;
};

/** Whether an event blocks time: free, cancelled and Weekbeat's own events don't; all-day events only when marked busy. */
function blocksTime(component: IcalComponent, allDay: boolean): boolean {
  // Sessions Weekbeat put there itself (#197): the plan knows them already.
  if (isOwnEvent(component.getFirstPropertyValue('uid'), component.getFirstPropertyValue('description'))) return false;
  const transp = String(component.getFirstPropertyValue('transp') ?? '').toUpperCase();
  const status = String(component.getFirstPropertyValue('status') ?? '').toUpperCase();
  if (status === 'CANCELLED' || transp === 'TRANSPARENT') return false;
  // Birthdays, holidays and "working from home" are all-day entries that rarely mean "no time at all"; a calendar
  // marks the ones that do as busy (TRANSP:OPAQUE).
  return !allDay || transp === 'OPAQUE';
}

/** Sorts and merges overlapping or touching blocks. */
export function mergeBlocks(blocks: { start: number; end: number }[]): { start: number; end: number }[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: { start: number; end: number }[] = [];
  for (const b of sorted) {
    const last = out.at(-1);
    if (last && b.start <= last.end) last.end = Math.max(last.end, b.end);
    else out.push({ ...b });
  }
  return out;
}

/**
 * Busy blocks of an iCal text between `from` and `to`: recurring events expanded (with their exceptions and moved
 * instances), time zones from the file's VTIMEZONE blocks or IANA names, free and cancelled events left out.
 */
export async function parseBusy(text: string, from: Date, to: Date): Promise<ParsedCalendar> {
  if (text.length > MAX_TEXT_CHARS) throw new IcalError('too-large', 'Calendar file is too large');
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new IcalError('not-ical', 'Not an iCal calendar');
  const ICAL = await loadIcal();
  let calendars: IcalComponent[];
  try {
    // One jCal object per VCALENDAR block: a single one, or a list when the text holds several.
    const parsed: unknown = ICAL.parse(text);
    const list = Array.isArray(parsed) && Array.isArray(parsed[0]) ? (parsed as unknown[]) : [parsed];
    calendars = list.map((c) => new ICAL.Component(c as never)).filter((c) => c.name === 'vcalendar');
  } catch {
    throw new IcalError('not-ical', 'The calendar could not be read');
  }
  if (!calendars.length) throw new IcalError('not-ical', 'Not an iCal calendar');

  const fromMs = from.getTime();
  const toMs_ = to.getTime();
  const raw: { start: number; end: number }[] = [];
  let truncated = false;
  let events = 0;

  // Each file brings its own zones; the registry is global in ical.js, so start from its defaults (UTC) each time.
  ICAL.TimezoneService.reset();
  for (const cal of calendars) {
    for (const vtz of cal.getAllSubcomponents('vtimezone')) {
      try {
        const tz = new ICAL.Timezone(vtz);
        if (tz.tzid && !ICAL.TimezoneService.has(tz.tzid)) ICAL.TimezoneService.register(tz);
      } catch {
        // A broken VTIMEZONE: times in that zone are read as IANA names or device time instead.
      }
    }

    // Series masters by UID, with their exceptions (RECURRENCE-ID) related to them.
    const masters = new Map<string, IcalEvent>();
    const singles: IcalEvent[] = [];
    const vevents = cal.getAllSubcomponents('vevent');
    for (const ve of vevents) {
      if (ve.hasProperty('recurrence-id')) continue;
      const ev = new ICAL.Event(ve);
      if (ev.isRecurring() && ev.uid && !masters.has(ev.uid)) masters.set(ev.uid, ev);
      else singles.push(ev);
    }
    for (const ve of vevents) {
      if (!ve.hasProperty('recurrence-id')) continue;
      const uid = String(ve.getFirstPropertyValue('uid') ?? '');
      const master = masters.get(uid);
      if (master) master.relateException(ve);
      else singles.push(new ICAL.Event(ve)); // A moved instance without its series: read it on its own.
    }

    const add = (component: IcalComponent, start: IcalTime, end: IcalTime | undefined) => {
      const allDay = start.isDate;
      if (!blocksTime(component, allDay)) return;
      const s = toMs(start, tzidOf(component, 'dtstart'));
      let e: number;
      if (end) e = toMs(end, tzidOf(component, component.hasProperty('dtend') ? 'dtend' : 'dtstart'));
      else if (allDay) e = s + 86_400_000;
      else return;
      if (!(e > s) || e <= fromMs || s >= toMs_) return;
      raw.push({ start: Math.max(s, fromMs), end: Math.min(e, toMs_) });
    };

    for (const ev of singles) {
      events++;
      try {
        if (ev.startDate) add(ev.component, ev.startDate, endOf(ev));
      } catch {
        // One unreadable event does not stop the others.
      }
    }
    for (const ev of masters.values()) {
      events++;
      try {
        const it = ev.iterator();
        for (let step = 0; ; step++) {
          if (step >= MAX_STEPS_PER_EVENT) {
            truncated = true;
            break;
          }
          const next = it.next();
          if (!next) break;
          const details = ev.getOccurrenceDetails(next);
          const startMs = toMs(details.startDate, tzidOf(details.item.component, 'dtstart'));
          if (startMs >= toMs_) {
            // A moved instance can start later than its slot: only stop once the slot itself is past the range.
            if (toMs(next, tzidOf(ev.component, 'dtstart')) >= toMs_) break;
            continue;
          }
          add(details.item.component, details.startDate, details.endDate);
        }
      } catch {
        // A series the parser cannot expand is left out rather than guessed.
      }
    }
  }

  let busy = mergeBlocks(raw);
  if (busy.length > MAX_BLOCKS) {
    busy = busy.slice(0, MAX_BLOCKS);
    truncated = true;
  }
  const iso = (ms: number) => new Date(ms).toISOString();
  return { busy: busy.map((b) => ({ start: iso(b.start), end: iso(b.end) })), events, truncated };
}

/** DTEND, or DTSTART + DURATION; undefined when the event has neither (a point in time blocks nothing). */
function endOf(ev: IcalEvent): IcalTime | undefined {
  if (ev.component.hasProperty('dtend') || ev.component.hasProperty('duration')) return ev.endDate;
  return undefined;
}

/**
 * The connector for the registry. `settings.text` is the iCal text and `settings.profileId` the person it belongs
 * to; the file or pasted text never leaves the device, so there are no permissions to declare.
 */
export const icalConnector: Connector = {
  id: ICAL_ID,
  name: 'iCal',
  kind: 'calendar',
  since: '0.2',
  capabilities: ['read-busy-times'],
  settings: [],
  permissions: [],
  async sync(ctx: SyncContext): Promise<SyncResult> {
    const text = String(ctx.settings.text ?? '');
    const profileId = String(ctx.settings.profileId ?? '');
    const { busy, truncated } = await parseBusy(text, new Date(ctx.from), new Date(ctx.to));
    const availability: Availability = {
      id: `${ICAL_ID}:${profileId}`,
      profileId,
      windows: [],
      busy: busy.map((b) => ({ ...b, source: ICAL_SOURCE })),
    };
    return { availability: [availability], warnings: truncated ? ['truncated'] : [] };
  },
};
