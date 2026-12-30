import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

class Store {
  [key: string]: unknown;
  getItem(k: string) {
    return (this[k] as string | undefined) ?? null;
  }
  setItem(k: string, v: string) {
    this[k] = v;
  }
  removeItem(k: string) {
    delete this[k];
  }
}
vi.mock('./look.ts', () => ({ applyLook: () => localStorage.setItem('weekbeat.look', '{}') }));
const { db } = await import('./db.ts');
const { deleteEverything, deleteHistory } = await import('./startOver.ts');

const location = { hash: '#/ich/daten' };
beforeEach(async () => {
  location.hash = '#/ich/daten';
  vi.stubGlobal('location', location);
  vi.stubGlobal('localStorage', new Store());
  vi.stubGlobal('sessionStorage', new Store());
  for (const table of db.tables) await table.clear();
  await db.profiles.bulkAdd([{ id: 'a' }, { id: 'b' }] as never[]);
  await db.loggedActivities.bulkAdd([
    { id: 'la', profileId: 'a' },
    { id: 'lb', profileId: 'b' },
  ] as never[]);
  await db.connectors.bulkAdd([
    { id: 'intervals-icu:a', profileId: 'a', enabledAt: '', accessToken: 'token-a', auto: true, unsorted: [] },
    { id: 'open-meteo', enabledAt: '' },
  ]);
  localStorage.setItem('weekbeat.noRestart', 'a|2026-11-01,b|2026-11-02');
  localStorage.setItem('weekbeat.lang', 'de');
  localStorage.setItem('other.site', 'stays');
  sessionStorage.setItem('weekbeat.intervals.pending', '{}');
});

describe('starting over', () => {
  it('deletes the history of one person and stops fetching it back by itself', async () => {
    await deleteHistory('a');
    expect(await db.loggedActivities.toCollection().primaryKeys()).toEqual(['lb']);
    expect(await db.connectors.get('intervals-icu:a')).toMatchObject({ accessToken: 'token-a', auto: false });
    expect(localStorage.getItem('weekbeat.noRestart')).toBe('b|2026-11-02');
    expect(await db.profiles.count()).toBe(2);
  });

  it('deletes everything on the device before it withdraws the access', async () => {
    const left: number[] = [];
    const calls = vi.fn<typeof fetch>(async () => {
      left.push(await db.connectors.count());
      return new Response(null, { status: 200 });
    });
    await deleteEverything(calls);
    expect(left).toEqual([0]);
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0);
    expect(Object.keys(localStorage)).toEqual(['other.site']);
    expect(Object.keys(sessionStorage)).toEqual([]);
    expect(location.hash).toBe('#/');
  });

  it('deletes everything even when intervals.icu cannot be reached', async () => {
    await deleteEverything(() => Promise.reject(new Error('offline')));
    expect(await db.connectors.count()).toBe(0);
  });
});

describe('what the app keeps beside the database', () => {
  // A new key needs a line on the privacy page (`privacy.device.text`, #261) before it goes into this list.
  it('is all named on the privacy page', () => {
    const files = Object.entries(
      import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
    ).filter(([name]) => !name.includes('.test.'));
    expect(files.length).toBeGreaterThan(50);
    const keys = files.flatMap(([, code]) => [...code.matchAll(/KEY = '([^']+)'/g)].map((m) => m[1]!));
    // Every key has a name ending in KEY, or it would be missed here.
    const others = files.filter(([, code]) => /(local|session)Storage\.setItem\((?!\w*KEY\b)/.test(code));
    expect(others.map(([name]) => name)).toEqual([]);
    expect(keys.filter((k) => k.startsWith('weekbeat.')).sort()).toEqual([
      'weekbeat.activeProfile',
      'weekbeat.google.pending',
      'weekbeat.intervals.pending',
      'weekbeat.lang',
      'weekbeat.look',
      'weekbeat.news',
      'weekbeat.noRestart',
      'weekbeat.notThatSession',
      'weekbeat.remind',
    ]);
  });
});
