import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXPORT_TABLES,
  ImportError,
  WeekbeatDB,
  exportAll,
  exportFileName,
  importAll,
  parseExportFile,
  summarizeExport,
} from './db.ts';
import { TABLE_SCHEMAS, validateRows } from './validate.ts';

let db: WeekbeatDB;
afterEach(async () => {
  await db.delete();
});

describe('WeekbeatDB', () => {
  it('keeps connector settings and the weather cache out of exports and imports', async () => {
    db = new WeekbeatDB('test-connectors');
    const location = { name: 'München, Bayern, Deutschland', latitude: 48.1, longitude: 11.6 };
    await db.connectors.add({ id: 'open-meteo', enabledAt: '2026-12-04T12:00:00Z', location });
    await db.weather.add({
      date: '2026-12-07',
      condition: 'clear',
      source: 'open-meteo',
      fetchedAt: '2026-12-04T12:00:00Z',
    });
    const file = await exportAll(db);
    expect(Object.keys(file.tables)).not.toContain('connectors');
    expect(Object.keys(file.tables)).not.toContain('weather');
    expect(JSON.stringify(file)).not.toContain('48.1');

    await importAll(db, JSON.parse(JSON.stringify(file)));
    expect(await db.connectors.get('open-meteo')).toMatchObject({ location });
  });

  it('round-trips data through export and import', async () => {
    db = new WeekbeatDB('test-roundtrip');
    await db.households.add({ id: 'h1', name: 'Wir', memberIds: ['p1'], sharedGoals: [], gameMode: 'solo' });
    const file = await exportAll(db);
    expect(file.tables.households).toHaveLength(1);

    await db.households.clear();
    await importAll(db, JSON.parse(JSON.stringify(file)));
    expect(await db.households.get('h1')).toMatchObject({ name: 'Wir' });
  });

  it('rejects files that are not Weekbeat exports', async () => {
    db = new WeekbeatDB('test-reject');
    await expect(importAll(db, { format: 'other', version: 1, exportedAt: '', tables: {} } as never)).rejects.toThrow();
    await expect(
      importAll(db, { format: 'weekbeat-export', version: 1, exportedAt: '', tables: { nope: [] } }),
    ).rejects.toThrow(/Unknown tables/);
  });
});

describe('parseExportFile', () => {
  const household = { id: 'h1', name: 'Wir', memberIds: [], sharedGoals: [], gameMode: 'solo' };
  const ok = {
    format: 'weekbeat-export',
    version: 1,
    exportedAt: '2026-11-22T10:00:00Z',
    tables: { households: [household] },
  };
  const withPlace = (bookingUrl: string) =>
    JSON.stringify({
      ...ok,
      tables: {
        places: [
          { id: 'p', name: 'Studio', kind: 'partner', membershipIds: [], categories: [], equipment: [], bookingUrl },
        ],
      },
    });

  const profile = {
    id: 'pr',
    householdId: 'h1',
    name: 'A',
    lang: 'de',
    level: 'beginner',
    goals: [],
    hobbies: [],
    limitations: [],
    game: { enabled: false },
  };
  const withProfile = (extra: object) => JSON.stringify({ ...ok, tables: { profiles: [{ ...profile, ...extra }] } });

  it('accepts a valid file', () => {
    expect(parseExportFile(JSON.stringify(ok)).tables.households).toHaveLength(1);
  });

  it.each([
    ['not-json', '{nope'],
    ['not-weekbeat', JSON.stringify({ format: 'other', version: 1, tables: {} })],
    ['not-weekbeat', 'null'],
    ['too-new', JSON.stringify({ ...ok, version: 99 })],
    ['too-new', JSON.stringify({ ...ok, version: 'x' })],
    ['too-new', JSON.stringify({ ...ok, version: undefined })],
    ['too-new', JSON.stringify({ ...ok, version: 0.5 })],
    ['bad-table', JSON.stringify({ ...ok, tables: { households: [{ ...household, extra: 1 }] } })],
    ['bad-table', JSON.stringify({ ...ok, tables: { households: [{ ...household, gameMode: 'hardcore' }] } })],
    ['bad-table', JSON.stringify({ ...ok, tables: { connectorSecrets: [] } })],
    ['bad-table', withPlace('javascript:alert(1)')],
    ['bad-table', withPlace('http://example.org')],
    ['bad-table', JSON.stringify({ ...ok, tables: { households: [{ name: 'no id' }] } })],
    ['bad-table', JSON.stringify({ ...ok, tables: { households: 'x' } })],
    ['bad-table', withProfile({ preferredSessionMin: 0 })],
    ['bad-table', withProfile({ preferredSessionMin: -30 })],
  ])('rejects %s', (reason, text) => {
    try {
      parseExportFile(text);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ImportError);
      expect((e as ImportError).reason).toBe(reason);
    }
  });

  it('accepts a positive session length', () => {
    expect(parseExportFile(withProfile({ preferredSessionMin: 45 })).tables.profiles).toHaveLength(1);
  });

  it('accepts pause periods and rejects malformed ones', () => {
    const pauses = [{ from: '2026-11-09', to: '2026-11-12' }];
    expect(parseExportFile(withProfile({ pauses })).tables.profiles).toHaveLength(1);
    expect(() => parseExportFile(withProfile({ pauses: [{ from: '9.11.2026', to: '2026-11-12' }] }))).toThrow(
      ImportError,
    );
  });

  it('accepts https links', () => {
    expect(parseExportFile(withPlace('https://example.org/book')).tables.places).toHaveLength(1);
  });

  it('names files by local date', () => {
    expect(exportFileName(new Date(2026, 10, 2, 23, 30))).toBe('weekbeat-2026-11-02.json');
  });
});

describe('export scope', () => {
  it('has a schema for exactly the exported tables, and they are all database tables', () => {
    expect(Object.keys(TABLE_SCHEMAS).sort()).toEqual([...EXPORT_TABLES].sort());
    const tables = new WeekbeatDB('test-scope').tables.map((t) => t.name);
    for (const name of EXPORT_TABLES) expect(tables).toContain(name);
  });

  it('exports only the allowlisted tables', async () => {
    db = new WeekbeatDB('test-export-scope');
    const file = await exportAll(db);
    expect(Object.keys(file.tables).sort()).toEqual([...EXPORT_TABLES].sort());
  });

  it('never exports fields that look like secrets', () => {
    // Guard for SECURITY.md: connector keys must live outside the exported tables.
    const source = Object.values(TABLE_SCHEMAS)
      .map((s) => s.toString())
      .join('\n');
    const schemaKeys = JSON.stringify(TABLE_SCHEMAS);
    expect(schemaKeys + source).not.toMatch(/secret|token|api_?key|password/i);
  });

  it('rejects the whole import when one row is invalid and keeps the old data', async () => {
    db = new WeekbeatDB('test-atomic');
    await db.households.add({ id: 'h1', name: 'Alt', memberIds: [], sharedGoals: [], gameMode: 'solo' });
    const bad = {
      format: 'weekbeat-export' as const,
      version: 1,
      exportedAt: '',
      tables: { households: [{ id: 'h2', name: 'Neu', memberIds: [], sharedGoals: [], gameMode: 'solo' }, { id: 3 }] },
    };
    await expect(importAll(db, bad)).rejects.toThrow(ImportError);
    expect((await db.households.toArray()).map((h) => h.name)).toEqual(['Alt']);
  });
});

describe('validateRows', () => {
  it('checks the Paths 2 fields (#107)', () => {
    const log = {
      id: 'l',
      profileId: 'p',
      activityTypeId: 'a',
      start: '2026-12-01T10:00',
      durationMin: 3,
      source: 'manual',
    };
    expect(validateRows('loggedActivities', [{ ...log, micro: true }])).toBeNull();
    // #128: the recording device, for the "Garmin [device model]" attribution.
    expect(validateRows('loggedActivities', [{ ...log, source: 'garmin', device: 'Edge 530' }])).toBeNull();
    expect(validateRows('loggedActivities', [{ ...log, device: 530 }])).toMatch(/device/);
    expect(validateRows('loggedActivities', [{ ...log, micro: false }])).toBe(
      'loggedActivities[0].micro: expected true',
    );
    const e = { id: 'e', profileId: 'p', pathId: 'x', startedOn: '2026-12-01' };
    expect(
      validateRows('pathEnrollments', [{ ...e, coopId: 'c', refresher: { stepId: 's', startedOn: '2027-01-04' } }]),
    ).toBeNull();
    expect(validateRows('pathEnrollments', [{ ...e, refresher: { stepId: 's' } }])).toMatch(/refresher\.startedOn/);
    expect(validateRows('pathEnrollments', [{ ...e, coopId: '' }])).toMatch(/coopId/);
  });

  it('round-trips the mix, work breaks and minutes from work (#134), and rejects wrong values', async () => {
    db = new WeekbeatDB('test-smarter-week');
    const profile = {
      id: 'p1',
      householdId: 'h1',
      name: 'A',
      lang: 'de' as const,
      level: 'beginner' as const,
      goals: [],
      hobbies: ['mtb'],
      limitations: [],
      game: { enabled: true },
      activityMix: [{ activityTypeId: 'mtb', amount: 'less' as const }],
      ridesInDark: true,
    };
    const window = { day: 1 as const, from: '12:00', to: '13:00', workBreak: true as const };
    const place = {
      id: 'x',
      name: 'X',
      kind: 'own' as const,
      membershipIds: [],
      categories: ['climbing'],
      equipment: [],
    };
    await db.profiles.add(profile);
    await db.availability.add({ id: 'a', profileId: 'p1', windows: [window], busy: [] });
    await db.places.add({ ...place, fromWorkMin: 5 });
    const file = parseExportFile(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    expect(await db.profiles.get('p1')).toEqual(profile);
    expect((await db.availability.get('a'))?.windows).toEqual([window]);
    expect((await db.places.get('x'))?.fromWorkMin).toBe(5);
    expect(
      validateRows('profiles', [{ ...profile, activityMix: [{ activityTypeId: 'mtb', amount: 'lots' }] }]),
    ).toMatch(/amount/);
    expect(validateRows('places', [{ ...place, fromWorkMin: 'near' }])).toMatch(/fromWorkMin/);
  });

  it('round-trips the gear at home (#201), and rejects unknown gear', async () => {
    db = new WeekbeatDB('test-gear');
    const household = {
      id: 'h1',
      name: 'Wir',
      memberIds: [],
      sharedGoals: [],
      gameMode: 'solo' as const,
      gear: ['band' as const, 'pullUpBar' as const],
    };
    await db.households.add(household);
    await importAll(db, parseExportFile(JSON.stringify(await exportAll(db))));
    expect(await db.households.get('h1')).toEqual(household);
    expect(validateRows('households', [{ ...household, gear: ['trampoline'] }])).toMatch(/gear/);
  });

  it('round-trips a booked class (#203), and rejects a wrong deadline', async () => {
    db = new WeekbeatDB('test-booking');
    const s = {
      id: 's1',
      profileId: 'p1',
      activityTypeId: 'yoga',
      start: '2026-11-26T18:30',
      durationMin: 60,
      why: { de: 'x', en: 'x' },
      status: 'accepted' as const,
      booking: { name: 'Yoga Flow', cancelBy: '2026-11-26T12:30' },
    };
    await db.plannedSessions.add(s);
    await importAll(db, parseExportFile(JSON.stringify(await exportAll(db))));
    expect(await db.plannedSessions.get('s1')).toEqual(s);
    expect(validateRows('plannedSessions', [{ ...s, booking: { cancelBy: 'soon' } }])).toMatch(/cancelBy/);
  });

  const badge = { id: 'b1', profileId: 'p1', key: 'k', earnedAt: '2026-11-22T10:00' };

  it('rejects keys that exist only on the prototype chain (#29)', () => {
    expect(validateRows('badges', [badge])).toBeNull();
    for (const key of ['toString', 'constructor', 'valueOf', 'hasOwnProperty']) {
      expect(validateRows('badges', [{ ...badge, [key]: 'x' }])).toBe(`badges[0].${key}: unknown field`);
    }
    // JSON.parse creates __proto__ as an own property, as an import file would.
    const row: unknown = JSON.parse(
      '{"id":"b1","profileId":"p1","key":"k","earnedAt":"2026-11-22T10:00","__proto__":{"polluted":true}}',
    );
    expect(validateRows('badges', [row])).toBe('badges[0].__proto__: unknown field');
  });

  it('accepts a planned session with a built-in workout and checks its fields', () => {
    const session = {
      id: 's1',
      profileId: 'p1',
      activityTypeId: 'bodyweight-moderate',
      start: '2026-12-01T18:00',
      durationMin: 25,
      why: { de: 'x', en: 'x' },
      status: 'proposed',
      workout: { templateId: 'core-round', exerciseIds: ['bird-dog'] },
    };
    expect(validateRows('plannedSessions', [session])).toBeNull();
    expect(validateRows('plannedSessions', [{ ...session, workout: { templateId: 'x', exerciseIds: [1] } }])).toBe(
      'plannedSessions[0].workout.exerciseIds[0]: expected non-empty text',
    );
  });

  it('only knows its own tables', () => {
    expect(validateRows('constructor', [{}])).toBe('constructor: unknown table');
    expect(validateRows('__proto__', [{}])).toBe('__proto__: unknown table');
  });
});

describe('summarizeExport', () => {
  it('counts people, planned sessions, logs and places; missing tables count as 0', () => {
    const file = {
      format: 'weekbeat-export' as const,
      version: 1,
      exportedAt: '2026-11-22T10:00:00Z',
      tables: { profiles: [{}, {}], plannedSessions: [{}, {}, {}], loggedActivities: [{}] },
    };
    expect(summarizeExport(file)).toEqual({ people: 2, planned: 3, logged: 1, places: 0 });
  });
});
