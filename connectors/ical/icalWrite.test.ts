import ICAL from 'ical.js';
import { describe, expect, it } from 'vitest';
import { parseBusy } from './ical.ts';
import { isOwnEvent, writeCalendar, type CalendarEntry } from './icalWrite.ts';

const now = new Date('2026-12-06T09:00:00Z');
const yoga: CalendarEntry = {
  id: 'plan:p1:2026-12-08T18:00:yoga',
  title: 'Yoga; ruhig, mit Übung\\Pause',
  start: '2026-12-08T18:00',
  durationMin: 45,
  place: 'Studio am Park, Hinterhaus',
};
const events = (text: string) =>
  new ICAL.Component(ICAL.parse(text) as never).getAllSubcomponents('vevent').map((c) => ({ c, e: new ICAL.Event(c) }));
const range = [new Date('2026-12-07T00:00:00Z'), new Date('2026-12-14T00:00:00Z')] as const;

describe('writeCalendar', () => {
  it('writes one event per session that a calendar reads back as it was, with one reminder', () => {
    const [{ c, e }] = events(writeCalendar([yoga], { now, remindMin: 60 })) as [ReturnType<typeof events>[0]];
    expect(e.summary).toBe(yoga.title);
    expect(e.location).toBe(yoga.place);
    expect(e.startDate.toJSDate()).toEqual(new Date(2026, 11, 8, 18, 0));
    expect(e.endDate.toJSDate()).toEqual(new Date(2026, 11, 8, 18, 45));
    const alarms = c.getAllSubcomponents('valarm');
    expect(alarms.map((a) => String(a.getFirstPropertyValue('trigger')))).toEqual(['-PT60M']);
  });

  it('leaves the reminder and the place out when there is none', () => {
    const text = writeCalendar([{ ...yoga, place: undefined }], { now });
    expect(text).not.toContain('VALARM');
    expect(text).not.toContain('LOCATION');
  });

  it('folds long lines at 75 bytes, ends lines with CRLF and lets no text break out of its line', () => {
    const title = `${'Ü'.repeat(80)}\r\nEND:VEVENT\u0007`;
    const text = writeCalendar([{ ...yoga, title }], { now });
    const lines = text.split('\r\n');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75 && !l.includes('\n'))).toBe(true);
    expect(events(text)[0]!.e.summary).toBe(`${'Ü'.repeat(80)}\nEND:VEVENT`);
  });

  it('keeps the same id for the same session and counts up when written again', () => {
    const [a] = events(writeCalendar([yoga], { now }));
    const [b] = events(writeCalendar([yoga], { now: new Date(now.getTime() + 120_000) }));
    expect(b!.e.uid).toBe(a!.e.uid);
    expect(b!.e.sequence).toBeGreaterThan(a!.e.sequence);
  });
});

describe('own entries coming back in an import', () => {
  it('never block the time they were planned for, also when the calendar gave them another id', async () => {
    const text = writeCalendar([yoga], { now, remindMin: 30 });
    expect((await parseBusy(text, ...range)).busy).toEqual([]);
    expect((await parseBusy(text.replace(/^UID:.*(\r\n .*)*/m, 'UID:other@google.com'), ...range)).busy).toEqual([]);
  });

  it('are the only ones left out', async () => {
    const other = writeCalendar([yoga], { now })
      .replace(/^UID:.*(\r\n .*)*/m, 'UID:x')
      .replace('#weekbeat', 'weekbeat?');
    expect((await parseBusy(other, ...range)).busy).toHaveLength(1);
    expect(isOwnEvent(undefined, undefined)).toBe(false);
  });
});
