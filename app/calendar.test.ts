import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll } from '../core/index.ts';
import { db } from './db.ts';
import { calendarStateId, calendarStatus, importCalendar, removeCalendar, weekStartOf } from './calendar.ts';

const now = new Date(2026, 11, 9, 12, 0); // Wednesday 9 Dec 2026, local time
const ics = (...events: [string, string][]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Weekbeat//Test//EN',
    ...events.flatMap(([s, e], i) => [
      'BEGIN:VEVENT',
      `UID:${i}@test`,
      `DTSTART:${s}`,
      `DTEND:${e}`,
      'SUMMARY:Dentist',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n');

beforeEach(async () => {
  await db.availability.clear();
  await db.connectors.clear();
});

describe('calendar in the app', () => {
  it('starts the range on Monday of this week', () => {
    expect(weekStartOf(now)).toEqual(new Date(2026, 11, 7));
    expect(weekStartOf(new Date(2026, 11, 13, 23, 0))).toEqual(new Date(2026, 11, 7));
    expect(weekStartOf(new Date(2026, 11, 7, 0, 0))).toEqual(new Date(2026, 11, 7));
  });

  it('stores busy times for the person next to their windows and other sources, and replaces them on re-import', async () => {
    await db.availability.add({
      id: 'av1',
      profileId: 'p1',
      windows: [{ day: 1, from: '18:00', to: '20:00' }],
      busy: [{ start: '2026-12-08T10:00:00.000Z', end: '2026-12-08T11:00:00.000Z', source: 'other' }],
    });
    const r = await importCalendar(
      'p1',
      ics(['20261208T170000Z', '20261208T180000Z'], ['20250101T080000Z', '20250101T090000Z']),
      now,
    );
    expect(r).toMatchObject({ blocks: 1, truncated: false });
    let row = await db.availability.get('av1');
    expect(row?.windows).toHaveLength(1);
    expect(row?.busy).toEqual([
      { start: '2026-12-08T10:00:00.000Z', end: '2026-12-08T11:00:00.000Z', source: 'other' },
      { start: '2026-12-08T17:00:00.000Z', end: '2026-12-08T18:00:00.000Z', source: 'ical' },
    ]);

    await importCalendar('p1', ics(['20261210T170000Z', '20261210T180000Z']), new Date(now.getTime() + 60_000));
    row = await db.availability.get('av1');
    expect(row?.busy.map((b) => [b.start, b.source])).toEqual([
      ['2026-12-08T10:00:00.000Z', 'other'],
      ['2026-12-10T17:00:00.000Z', 'ical'],
    ]);
    const status = await calendarStatus('p1');
    expect(status?.blocks).toBe(1);
    expect(status?.state).toMatchObject({ id: calendarStateId('p1'), profileId: 'p1', enabledAt: now.toISOString() });
    expect(status?.state?.importedAt).toBe(new Date(now.getTime() + 60_000).toISOString());
  });

  it('creates availability for a person without one and keeps people apart', async () => {
    await importCalendar('p2', ics(['20261208T170000Z', '20261208T180000Z']), now);
    expect(await db.availability.where('profileId').equals('p2').count()).toBe(1);
    expect(await calendarStatus('p1')).toBeNull();
  });

  it('removes only calendar times and the import record', async () => {
    await db.availability.add({ id: 'av1', profileId: 'p1', windows: [], busy: [] });
    await importCalendar('p1', ics(['20261208T170000Z', '20261208T180000Z']), now);
    await removeCalendar('p1');
    expect((await db.availability.get('av1'))?.busy).toEqual([]);
    expect(await calendarStatus('p1')).toBeNull();
  });

  it('exports busy times only: no titles and no import record', async () => {
    await importCalendar('p1', ics(['20261208T170000Z', '20261208T180000Z']), now);
    const file = JSON.stringify(await exportAll(db));
    expect(file).not.toContain('Dentist');
    expect(file).not.toContain('ical:p1');
    expect(file).toContain('"source":"ical"');
  });

  it('shows and removes the calendar times after a restore on a new device', async () => {
    await importCalendar('p1', ics(['20261208T170000Z', '20261208T180000Z']), now);
    const file = await exportAll(db);
    await db.connectors.clear();
    await importAll(db, file);
    expect(await calendarStatus('p1')).toEqual({ blocks: 1, lastEnd: '2026-12-08T18:00:00.000Z' });
    await removeCalendar('p1');
    expect(await calendarStatus('p1')).toBeNull();
  });

  it('writes nothing when the text is not a calendar', async () => {
    await expect(importCalendar('p1', 'not a calendar', now)).rejects.toMatchObject({ reason: 'not-ical' });
    expect(await db.availability.count()).toBe(0);
    expect(await db.connectors.count()).toBe(0);
  });
});
