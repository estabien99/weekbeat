import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAll } from '../core/index.ts';
import { db } from './db.ts';

// The public client id comes from the build; set it before the module reads it.
vi.stubEnv('VITE_INTERVALS_CLIENT_ID', 'weekbeat-test');
const garmin = await import('./garmin.ts');
const {
  allowDistance,
  finishConnect,
  startConnect,
  sortRecording,
  syncGarmin,
  disconnectGarmin,
  deleteGarminActivities,
  garminStatus,
  garminNews,
  autoSyncGarmin,
  setAutoSync,
} = garmin;

const now = new Date(2026, 11, 9, 12, 0); // Wednesday 9 Dec 2026, local time

/** A small browser: address, history and this tab's storage. */
function browser(url = 'https://example.github.io/weekbeat/') {
  const store = new Map<string, string>();
  const loc = new URL(url);
  const location = {
    get origin() {
      return loc.origin;
    },
    get pathname() {
      return loc.pathname;
    },
    get search() {
      return loc.search;
    },
    get hash() {
      return loc.hash;
    },
    assign: vi.fn(),
  };
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', {
    replaceState: (_: unknown, __: string, to: string) => {
      const next = new URL(to, loc);
      loc.pathname = next.pathname;
      loc.search = next.search;
      loc.hash = next.hash;
    },
  });
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return {
    location,
    back(query: string) {
      loc.search = query;
    },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function fetchStub(routes: Record<string, () => Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const key = Object.keys(routes).find((k) => String(url).startsWith(k));
    if (!key) throw new TypeError('offline');
    return routes[key]!();
  }) as typeof fetch;
  return { fn, calls };
}
const TOKEN = 'https://intervals.icu/api/oauth/token';
const LIST = 'https://intervals.icu/api/v1/athlete/0/activities';
const REVOKE = 'https://intervals.icu/api/v1/disconnect-app';

beforeEach(async () => {
  await db.connectors.clear();
  await db.loggedActivities.clear();
  await db.activityTypes.clear();
  garmin.clearRedirect();
});
afterEach(() => vi.unstubAllGlobals());

async function connect(b = browser()) {
  await startConnect('p1', now);
  const sent = new URL(b.location.assign.mock.calls[0]![0] as string);
  b.back(`?code=abc&state=${sent.searchParams.get('state')}`);
  const f = fetchStub({ [TOKEN]: () => json({ access_token: 'secret-token', athlete: { name: 'Alex' } }) });
  return { sent, result: await finishConnect(f.fn), calls: f.calls };
}

describe('connecting', () => {
  it('records consent, sends the person to intervals.icu with PKCE and comes back to the settings', async () => {
    const b = browser();
    const { sent, result, calls } = await connect(b);
    expect(sent.origin + sent.pathname).toBe('https://intervals.icu/oauth/authorize');
    expect(sent.searchParams.get('client_id')).toBe('weekbeat-test');
    expect(sent.searchParams.get('redirect_uri')).toBe('https://example.github.io/weekbeat/');
    expect(sent.searchParams.get('code_challenge_method')).toBe('S256');
    expect(result).toEqual({ kind: 'connected', profileId: 'p1' });
    expect(garmin.peekRedirect()).toEqual(result);
    // The code is gone from the address; the settings page shows.
    expect(b.location.search).toBe('');
    expect(b.location.hash).toBe('#/ich/verbindungen');
    const body = Object.fromEntries(calls[0]!.init!.body as URLSearchParams);
    expect(body.client_id).toBe('weekbeat-test');
    expect(body.code).toBe('abc');
    expect(body.code_verifier).toMatch(/^[A-Za-z0-9\-._~]{64}$/);
    expect(body).not.toHaveProperty('client_secret');
    const state = await db.connectors.get('intervals-icu:p1');
    expect(state).toMatchObject({ profileId: 'p1', accessToken: 'secret-token', athleteName: 'Alex' });
    expect(state!.consentAt).toBe(now.toISOString());
  });

  it('does nothing on a normal start', async () => {
    browser();
    expect(await finishConnect(fetchStub({}).fn)).toEqual({ kind: 'none' });
    expect(garmin.peekRedirect()).toBeNull();
  });

  it('refuses a return it did not start, or with another state', async () => {
    const b = browser();
    b.back('?code=abc&state=forged');
    expect(await finishConnect(fetchStub({}).fn)).toEqual({ kind: 'error', reason: 'state' });
    await startConnect('p1', now);
    b.back('?code=abc&state=forged');
    expect(await finishConnect(fetchStub({}).fn)).toEqual({ kind: 'error', reason: 'state' });
    expect((await db.connectors.get('intervals-icu:p1'))?.accessToken).toBeUndefined();
  });

  it('reports a declined sign-in and a failed exchange', async () => {
    const b = browser();
    await startConnect('p1', now);
    b.back('?error=access_denied');
    expect(await finishConnect(fetchStub({}).fn)).toEqual({ kind: 'error', reason: 'denied' });
    await startConnect('p1', now);
    const sent = new URL(b.location.assign.mock.calls[1]![0] as string);
    b.back(`?code=abc&state=${sent.searchParams.get('state')}`);
    expect(await finishConnect(fetchStub({ [TOKEN]: () => json({}, 400) }).fn)).toEqual({
      kind: 'error',
      reason: 'unauthorized',
    });
  });

  it('needs the consent record to keep a token', async () => {
    const b = browser();
    await startConnect('p1', now);
    const sent = new URL(b.location.assign.mock.calls[0]![0] as string);
    await db.connectors.clear();
    b.back(`?code=abc&state=${sent.searchParams.get('state')}`);
    const f = fetchStub({ [TOKEN]: () => json({ access_token: 't' }) });
    expect(await finishConnect(f.fn)).toEqual({ kind: 'error', reason: 'state' });
    expect(await db.connectors.count()).toBe(0);
  });

  it('never puts the token into the export', async () => {
    await connect();
    const file = await exportAll(db);
    expect(JSON.stringify(file)).not.toContain('secret-token');
  });
});

describe('syncing', () => {
  const list = () =>
    json([
      {
        id: 'i1',
        start_date_local: '2026-12-08T17:05:00',
        type: 'MountainBikeRide',
        moving_time: 5400,
        device_name: 'Edge 530',
        source: 'GARMIN_CONNECT',
      },
      {
        id: 'i2',
        start_date_local: '2026-12-07T07:00:00',
        type: 'Velomobile',
        moving_time: 3600,
        source: 'GARMIN_CONNECT',
      },
      { id: 'i3', source: 'STRAVA' },
    ]);

  it('reads kilometres only once the person agreed to them, and adds them to what is there', async () => {
    const far = () =>
      json([
        {
          id: 'i1',
          start_date_local: '2026-12-08T17:05:00',
          type: 'MountainBikeRide',
          moving_time: 5400,
          distance: 18240.6,
          source: 'GARMIN_CONNECT',
        },
      ]);
    const fields = (f: ReturnType<typeof fetchStub>) => new URL(f.calls[0]!.url).searchParams.get('fields')!.split(',');
    await connect();
    // A connection from before kilometres were part of the consent.
    await db.connectors.update('intervals-icu:p1', { distance: undefined });
    const before = fetchStub({ [LIST]: list });
    await syncGarmin('p1', now, before.fn);
    expect(fields(before)).not.toContain('distance');

    await allowDistance('p1', now);
    const after = fetchStub({ [LIST]: far });
    expect((await syncGarmin('p1', now, after.fn)).added).toBe(0);
    expect(fields(after)).toContain('distance');
    expect((await db.loggedActivities.toArray()).map((l) => l.distanceKm)).toEqual([18.24]);
  });

  it('fetches the last weeks once and logs new activities as Garmin with the device', async () => {
    await connect();
    const f = fetchStub({ [LIST]: list });
    expect(await syncGarmin('p1', now, f.fn)).toEqual({ added: 1, unsorted: 1, unavailable: 1 });
    const url = new URL(f.calls[0]!.url);
    // Monday 9 Nov (four weeks before this week's Monday) up to today.
    expect(url.searchParams.get('oldest')).toBe('2026-11-09');
    expect(url.searchParams.get('newest')).toBe('2026-12-09');
    expect((f.calls[0]!.init!.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
    const [log] = await db.loggedActivities.toArray();
    expect(log).toMatchObject({
      profileId: 'p1',
      activityTypeId: 'mtb',
      start: '2026-12-08T17:05',
      durationMin: 90,
      source: 'garmin',
      sourceRef: 'intervals:i1',
      device: 'Edge 530',
    });
    expect((await db.connectors.get('intervals-icu:p1'))!.syncedAt).toBe(now.toISOString());
    // A second sync adds nothing.
    expect((await syncGarmin('p1', now, fetchStub({ [LIST]: list }).fn)).added).toBe(0);
    expect(await garminStatus('p1')).toMatchObject({ activities: 1 });
  });

  it('asks what an unknown recording was, once', async () => {
    await connect();
    const sync = () => syncGarmin('p1', now, fetchStub({ [LIST]: list }).fn);
    const waiting = async () => (await garminStatus('p1'))!.state.unsorted!;
    await sync();
    const [kite] = await waiting();
    expect(kite).toMatchObject({ type: 'Velomobile', start: '2026-12-07T07:00', durationMin: 60 });
    await sortRecording('p1', kite!, 'surfing');
    // A second tap changes nothing.
    await sortRecording('p1', kite!, 'surfing');
    const logs = (await db.loggedActivities.toArray()).filter((l) => l.activityTypeId === 'surfing');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ sourceRef: 'intervals:i2', source: 'garmin', durationMin: 60 });
    expect(logs[0]).not.toHaveProperty('type');
    expect(await waiting()).toEqual([]);
    expect((await sync()).unsorted).toBe(0);

    // Left out: no log, and not asked again.
    await db.loggedActivities.clear();
    expect((await sync()).unsorted).toBe(1);
    await sortRecording('p1', kite!, undefined);
    expect((await sync()).unsorted).toBe(0);
    expect(await db.loggedActivities.count()).toBe(1);
  });

  it('needs a connection, and forgets a token intervals.icu no longer accepts', async () => {
    browser();
    await expect(syncGarmin('p1', now, fetchStub({}).fn)).rejects.toMatchObject({ reason: 'unauthorized' });
    await connect();
    await expect(syncGarmin('p1', now, fetchStub({ [LIST]: () => json({}, 401) }).fn)).rejects.toMatchObject({
      reason: 'unauthorized',
    });
    const state = await db.connectors.get('intervals-icu:p1');
    expect(state?.accessToken).toBeUndefined();
    expect(state?.consentAt).toBeDefined();
    // Other failures keep the token.
    await connect();
    await expect(syncGarmin('p1', now, fetchStub({}).fn)).rejects.toMatchObject({ reason: 'network' });
    expect((await db.connectors.get('intervals-icu:p1'))?.accessToken).toBe('secret-token');
  });
});

describe('disconnecting', () => {
  it('withdraws access, forgets the token and keeps or deletes the activities', async () => {
    await connect();
    await syncGarmin(
      'p1',
      now,
      fetchStub({
        [LIST]: () =>
          json([
            {
              id: 'i1',
              start_date_local: '2026-12-08T17:05:00',
              type: 'Run',
              moving_time: 1800,
              source: 'GARMIN_CONNECT',
            },
          ]),
      }).fn,
    );
    const f = fetchStub({ [REVOKE]: () => new Response(null, { status: 200 }) });
    expect(await disconnectGarmin('p1', false, f.fn)).toEqual({ revoked: true, removed: 0 });
    expect(f.calls[0]!.init?.method).toBe('DELETE');
    expect(await db.connectors.get('intervals-icu:p1')).toBeUndefined();
    // The activities stay and still show, so they can be deleted later.
    expect(await garminStatus('p1')).toMatchObject({ activities: 1 });
    expect(await deleteGarminActivities('p1')).toBe(1);
    expect(await garminStatus('p1')).toBeNull();
  });

  it('removes the connection on the device even when intervals.icu is unreachable', async () => {
    await connect();
    expect(await disconnectGarmin('p1', true, fetchStub({}).fn)).toEqual({ revoked: false, removed: 0 });
    expect(await db.connectors.count()).toBe(0);
    // Nothing to withdraw without a token.
    expect(await disconnectGarmin('p1', false, fetchStub({}).fn)).toEqual({ revoked: true, removed: 0 });
  });
});

describe('deleting what was taken over (#259)', () => {
  const unknown = () =>
    json([
      {
        id: 'i9',
        source: 'GARMIN_CONNECT',
        start_date_local: '2026-12-08T18:00:00',
        type: 'Workout',
        moving_time: 3600,
      },
    ]);

  it('forgets recordings that wait for an answer, too', async () => {
    await connect();
    expect((await syncGarmin('p1', now, fetchStub({ [LIST]: unknown }).fn)).unsorted).toBe(1);
    expect(await deleteGarminActivities('p1')).toBe(1);
    const row = await db.connectors.get('intervals-icu:p1');
    expect(row?.unsorted).toBeUndefined();
    expect(row?.leftOut).toBeUndefined();
    expect(row?.accessToken).toBeTruthy();
  });

  it('lets a fetch that is under way bring nothing back', async () => {
    await connect();
    const slow: typeof fetch = async () => {
      await deleteGarminActivities('p1');
      return unknown();
    };
    expect(await syncGarmin('p1', now, slow)).toEqual({ added: 0, unsorted: 0, unavailable: 0 });
    expect((await db.connectors.get('intervals-icu:p1'))?.unsorted).toBeUndefined();
  });
});

describe('after an import with other people', () => {
  const state = (id: string, profileId: string, accessToken?: string) => ({
    id,
    profileId,
    enabledAt: now.toISOString(),
    ...(accessToken ? { accessToken } : {}),
  });
  beforeEach(async () => {
    await db.profiles.clear();
    await db.profiles.add({ id: 'kept' } as never);
    await db.connectors.bulkAdd([
      state('intervals-icu:gone', 'gone', 'old-token'),
      state('ical:gone', 'gone'),
      state('intervals-icu:kept', 'kept', 'my-token'),
      { id: 'open-meteo', enabledAt: now.toISOString() },
    ]);
  });
  afterEach(() => db.profiles.clear());

  it('withdraws and forgets only the connections of people who are gone', async () => {
    const { fn, calls } = fetchStub({ [REVOKE]: () => json({}) });
    expect(await garmin.dropReplacedConnections(fn)).toEqual({ unrevoked: 0 });
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0]!.init)).toContain('old-token');
    expect((await db.connectors.toArray()).map((c) => c.id).sort()).toEqual(['intervals-icu:kept', 'open-meteo']);
  });

  it('forgets the token even when intervals.icu is unreachable, and says so', async () => {
    expect(await garmin.dropReplacedConnections(fetchStub({}).fn)).toEqual({ unrevoked: 1 });
    expect(await db.connectors.get('intervals-icu:gone')).toBeUndefined();
  });
});

describe('fetching by itself', () => {
  const ride = (id: string) => () =>
    json([
      {
        id,
        start_date_local: '2026-12-08T17:05:00',
        type: 'MountainBikeRide',
        moving_time: 5400,
        source: 'GARMIN_CONNECT',
      },
    ]);
  const later = (min: number) => new Date(now.getTime() + min * 60_000);
  const state = () => db.connectors.get('intervals-icu:p1');

  it('asks when the app opens, but not again within a quarter of an hour, also after an error', async () => {
    await connect();
    const f = fetchStub({ [LIST]: ride('i1') });
    await autoSyncGarmin(later(100), f.fn);
    await autoSyncGarmin(later(110), f.fn);
    expect(f.calls).toHaveLength(1);
    expect(await db.loggedActivities.count()).toBe(1);
    const broken = fetchStub({ [LIST]: () => json({}, 500) });
    await autoSyncGarmin(later(120), broken.fn);
    await autoSyncGarmin(later(125), broken.fn);
    expect(broken.calls).toHaveLength(1);
    await autoSyncGarmin(later(140), f.fn);
    expect(f.calls).toHaveLength(2);
  });

  it('needs a yes on connections from before, and stays off after a no', async () => {
    await connect();
    await syncGarmin('p1', now, fetchStub({ [LIST]: ride('i1') }).fn);
    await db.connectors.update('intervals-icu:p1', { auto: undefined });
    const f = fetchStub({ [LIST]: ride('i1') });
    await autoSyncGarmin(later(200), f.fn);
    expect(f.calls).toHaveLength(0);
    expect(garminNews(await state())).toBe('offer');
    await setAutoSync('p1', false, now);
    await autoSyncGarmin(later(200), f.fn);
    expect(f.calls).toHaveLength(0);
    expect(garminNews(await state())).toBeUndefined();
    await setAutoSync('p1', true, later(200));
    expect((await state())!.consentAt).toBe(later(200).toISOString());
    await autoSyncGarmin(later(200), f.fn);
    expect(f.calls).toHaveLength(1);
  });

  it('says so when the access is gone, and asks no more', async () => {
    await connect();
    await syncGarmin('p1', now, fetchStub({ [LIST]: ride('i1') }).fn);
    const gone = fetchStub({ [LIST]: () => json({}, 401) });
    await autoSyncGarmin(later(300), gone.fn);
    expect(garminNews(await state())).toBe('lapsed');
    await autoSyncGarmin(later(400), gone.fn);
    expect(gone.calls).toHaveLength(1);
  });

  it('brings nothing back that was deleted, and nothing in after disconnecting meanwhile', async () => {
    await connect();
    await syncGarmin('p1', now, fetchStub({ [LIST]: ride('i1') }).fn);
    await deleteGarminActivities('p1');
    const f = fetchStub({ [LIST]: ride('i1') });
    await autoSyncGarmin(later(500), f.fn);
    expect(f.calls).toHaveLength(0);
    const slow: typeof fetch = async () => {
      await db.connectors.delete('intervals-icu:p1');
      return ride('i1')();
    };
    expect((await syncGarmin('p1', now, slow)).added).toBe(0);
    expect(await db.loggedActivities.count()).toBe(0);
  });
});
