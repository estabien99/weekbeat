import { describe, expect, it } from 'vitest';
import {
  ICAL_SOURCE,
  IcalError,
  MAX_STEPS_PER_EVENT,
  icalConnector,
  mergeBlocks,
  parseBusy,
  zonedToUtc,
} from './ical.ts';

/** Hand-written calendars only: no real calendar data in the repo. Lines are joined with CRLF as RFC 5545 asks. */
const cal = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Weekbeat//Test//EN', ...lines, 'END:VCALENDAR'].join('\r\n');

const BERLIN_TZ = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];

// Week of Monday 7 Dec 2026 to Monday 14 Dec 2026 (UTC bounds are fine: the test events sit well inside).
const FROM = new Date('2026-12-07T00:00:00Z');
const TO = new Date('2026-12-14T00:00:00Z');

describe('iCal connector', () => {
  it('reads busy times only, sends nothing and has nothing to type', () => {
    expect(icalConnector.kind).toBe('calendar');
    expect(icalConnector.capabilities).toEqual(['read-busy-times']);
    expect(icalConnector.permissions).toEqual([]);
    expect(icalConnector.settings).toEqual([]);
  });

  it('turns a single UTC event into one busy block, nothing else kept', async () => {
    const text = cal(
      ...event(
        'UID:a@test',
        'DTSTART:20261208T170000Z',
        'DTEND:20261208T183000Z',
        'SUMMARY:Secret meeting',
        'LOCATION:Somewhere',
        'DESCRIPTION:Private',
      ),
    );
    const r = await parseBusy(text, FROM, TO);
    expect(r).toEqual({
      busy: [{ start: '2026-12-08T17:00:00.000Z', end: '2026-12-08T18:30:00.000Z' }],
      events: 1,
      truncated: false,
    });
    expect(JSON.stringify(r)).not.toMatch(/Secret|Somewhere|Private/);
  });

  it('reads zoned times through the VTIMEZONE block, across a DST change', async () => {
    const text = cal(
      ...BERLIN_TZ,
      ...event('UID:w@test', 'DTSTART;TZID=Europe/Berlin:20261208T180000', 'DTEND;TZID=Europe/Berlin:20261208T190000'),
      ...event('UID:s@test', 'DTSTART;TZID=Europe/Berlin:20260707T180000', 'DTEND;TZID=Europe/Berlin:20260707T190000'),
    );
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      { start: '2026-12-08T17:00:00.000Z', end: '2026-12-08T18:00:00.000Z' },
    ]);
    const summer = await parseBusy(text, new Date('2026-07-06T00:00:00Z'), new Date('2026-07-13T00:00:00Z'));
    expect(summer.busy).toEqual([{ start: '2026-07-07T16:00:00.000Z', end: '2026-07-07T17:00:00.000Z' }]);
  });

  it('reads an IANA TZID without a VTIMEZONE block in that zone', async () => {
    // Berlin was defined by the previous test's file; each parse starts without it.
    const text = cal(
      ...event('UID:n@test', 'DTSTART;TZID=Europe/Berlin:20261209T080000', 'DTEND;TZID=Europe/Berlin:20261209T090000'),
      ...event('UID:t@test', 'DTSTART;TZID=Asia/Tokyo:20261210T090000', 'DTEND;TZID=Asia/Tokyo:20261210T100000'),
    );
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      { start: '2026-12-09T07:00:00.000Z', end: '2026-12-09T08:00:00.000Z' },
      { start: '2026-12-10T00:00:00.000Z', end: '2026-12-10T01:00:00.000Z' },
    ]);
  });

  it('reads floating times in device time', async () => {
    const text = cal(...event('UID:f@test', 'DTSTART:20261210T120000', 'DTEND:20261210T130000'));
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      {
        start: new Date(2026, 11, 10, 12, 0).toISOString(),
        end: new Date(2026, 11, 10, 13, 0).toISOString(),
      },
    ]);
  });

  it('expands a weekly series with an exception and a moved instance', async () => {
    const text = cal(
      ...BERLIN_TZ,
      ...event(
        'UID:series@test',
        // Tuesdays and Thursdays 18:00–19:00 Berlin, from 1 Dec 2026.
        'DTSTART;TZID=Europe/Berlin:20261201T180000',
        'DTEND;TZID=Europe/Berlin:20261201T190000',
        'RRULE:FREQ=WEEKLY;BYDAY=TU,TH',
        // Thursday 10 Dec is off.
        'EXDATE;TZID=Europe/Berlin:20261210T180000',
      ),
      // Tuesday 8 Dec moved to Wednesday 9 Dec 07:00–08:00.
      ...event(
        'UID:series@test',
        'RECURRENCE-ID;TZID=Europe/Berlin:20261208T180000',
        'DTSTART;TZID=Europe/Berlin:20261209T070000',
        'DTEND;TZID=Europe/Berlin:20261209T080000',
      ),
    );
    const r = await parseBusy(text, FROM, TO);
    expect(r.events).toBe(1);
    expect(r.busy).toEqual([{ start: '2026-12-09T06:00:00.000Z', end: '2026-12-09T07:00:00.000Z' }]);
  });

  it('keeps a moved instance that lands inside the range from a slot outside it', async () => {
    const text = cal(
      ...event('UID:m@test', 'DTSTART:20261201T170000Z', 'DTEND:20261201T180000Z', 'RRULE:FREQ=WEEKLY;COUNT=2'),
      // The 8 Dec slot moves into the week; the range here starts on 9 Dec.
      ...event('UID:m@test', 'RECURRENCE-ID:20261208T170000Z', 'DTSTART:20261210T170000Z', 'DTEND:20261210T180000Z'),
    );
    const r = await parseBusy(text, new Date('2026-12-09T00:00:00Z'), TO);
    expect(r.busy).toEqual([{ start: '2026-12-10T17:00:00.000Z', end: '2026-12-10T18:00:00.000Z' }]);
  });

  it('reads a moved instance without its series on its own', async () => {
    const text = cal(
      ...event('UID:o@test', 'RECURRENCE-ID:20261201T170000Z', 'DTSTART:20261211T170000Z', 'DTEND:20261211T173000Z'),
    );
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      { start: '2026-12-11T17:00:00.000Z', end: '2026-12-11T17:30:00.000Z' },
    ]);
  });

  it('leaves out free and cancelled events, and all-day events unless marked busy', async () => {
    const text = cal(
      ...event('UID:1@test', 'DTSTART:20261208T080000Z', 'DTEND:20261208T090000Z', 'TRANSP:TRANSPARENT'),
      ...event('UID:2@test', 'DTSTART:20261208T100000Z', 'DTEND:20261208T110000Z', 'STATUS:CANCELLED'),
      ...event('UID:3@test', 'DTSTART;VALUE=DATE:20261209', 'DTEND;VALUE=DATE:20261210', 'SUMMARY:Birthday'),
      ...event('UID:4@test', 'DTSTART;VALUE=DATE:20261211', 'TRANSP:OPAQUE', 'SUMMARY:Away'),
    );
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      { start: new Date(2026, 11, 11).toISOString(), end: new Date(2026, 11, 12).toISOString() },
    ]);
  });

  it('uses DURATION, skips events without an end and clips to the range', async () => {
    const text = cal(
      ...event('UID:d@test', 'DTSTART:20261208T170000Z', 'DURATION:PT45M'),
      ...event('UID:p@test', 'DTSTART:20261208T200000Z'),
      ...event('UID:c@test', 'DTSTART:20261206T220000Z', 'DTEND:20261207T020000Z'),
      ...event('UID:x@test', 'DTSTART:20261220T080000Z', 'DTEND:20261220T090000Z'),
    );
    expect((await parseBusy(text, FROM, TO)).busy).toEqual([
      { start: '2026-12-07T00:00:00.000Z', end: '2026-12-07T02:00:00.000Z' },
      { start: '2026-12-08T17:00:00.000Z', end: '2026-12-08T17:45:00.000Z' },
    ]);
  });

  it('reads every calendar in a text that holds several', async () => {
    const text = [
      cal(...event('UID:1@test', 'DTSTART:20261208T170000Z', 'DTEND:20261208T180000Z')),
      cal(...event('UID:2@test', 'DTSTART:20261209T170000Z', 'DTEND:20261209T180000Z')),
    ].join('\r\n');
    const r = await parseBusy(text, FROM, TO);
    expect(r.events).toBe(2);
    expect(r.busy.map((b) => b.start)).toEqual(['2026-12-08T17:00:00.000Z', '2026-12-09T17:00:00.000Z']);
  });

  it('merges overlapping and touching blocks', () => {
    expect(
      mergeBlocks([
        { start: 5, end: 8 },
        { start: 1, end: 3 },
        { start: 3, end: 4 },
        { start: 6, end: 7 },
      ]),
    ).toEqual([
      { start: 1, end: 4 },
      { start: 5, end: 8 },
    ]);
  });

  it('stops a runaway series and says so', async () => {
    const text = cal(
      ...event('UID:r@test', 'DTSTART:20200101T000000Z', 'DTEND:20200101T000001Z', 'RRULE:FREQ=SECONDLY'),
    );
    const r = await parseBusy(text, FROM, TO);
    expect(r.truncated).toBe(true);
    expect(r.busy).toEqual([]);
    expect(MAX_STEPS_PER_EVENT).toBeGreaterThan(1000);
  });

  it('rejects text that is not a calendar', async () => {
    await expect(parseBusy('hello', FROM, TO)).rejects.toMatchObject({ reason: 'not-ical' });
    await expect(parseBusy('BEGIN:VCALENDAR\r\nBROKEN', FROM, TO)).rejects.toBeInstanceOf(IcalError);
    await expect(parseBusy('x'.repeat(10_000_001), FROM, TO)).rejects.toMatchObject({ reason: 'too-large' });
  });

  it('converts wall time in an IANA zone, and refuses other names', () => {
    const wall = { year: 2026, month: 12, day: 8, hour: 18, minute: 0, second: 0 };
    expect(new Date(zonedToUtc(wall, 'Europe/Berlin') ?? 0).toISOString()).toBe('2026-12-08T17:00:00.000Z');
    expect(new Date(zonedToUtc({ ...wall, month: 7 }, 'Europe/Berlin') ?? 0).toISOString()).toBe(
      '2026-07-08T16:00:00.000Z',
    );
    expect(zonedToUtc(wall, 'W. Europe Standard Time')).toBeUndefined();
  });

  it('syncs into busy blocks for one person, tagged with its source', async () => {
    const text = cal(...event('UID:a@test', 'DTSTART:20261208T170000Z', 'DTEND:20261208T180000Z'));
    const r = await icalConnector.sync({
      settings: { text, profileId: 'p1' },
      from: FROM.toISOString(),
      to: TO.toISOString(),
    });
    expect(r.availability).toEqual([
      {
        id: 'ical:p1',
        profileId: 'p1',
        windows: [],
        busy: [{ start: '2026-12-08T17:00:00.000Z', end: '2026-12-08T18:00:00.000Z', source: ICAL_SOURCE }],
      },
    ]);
    expect(r.warnings).toEqual([]);
  });
});
