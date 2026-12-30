import { describe, expect, it } from 'vitest';
import type { ActivityType } from '../../core/index.ts';
import catalogue from '../../knowledge/activities.json';
import {
  FIELDS,
  INTERVALS_TO_FIT,
  IntervalsError,
  REVOKE_URL,
  SCOPE,
  TOKEN_URL,
  authorizeUrl,
  codeChallenge,
  exchangeCode,
  fetchActivities,
  garminAttribution,
  intervalsIcu,
  matchActivityType,
  parseActivities,
  randomVerifier,
  revoke,
  toLogs,
} from './intervalsIcu.ts';

const types = catalogue as unknown as ActivityType[];

/** A fetch stub that records requests and answers with `reply`. */
function stub(reply: () => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return reply();
  }) as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const activity = (over: Record<string, unknown> = {}) => ({
  id: 'i101',
  start_date_local: '2026-12-08T17:05:12',
  type: 'MountainBikeRide',
  moving_time: 7740,
  elapsed_time: 8000,
  device_name: 'Edge 530',
  source: 'GARMIN_CONNECT',
  ...over,
});

describe('PKCE', () => {
  it('makes verifiers from the RFC 7636 alphabet at the asked length', () => {
    const v = randomVerifier();
    expect(v).toMatch(/^[A-Za-z0-9\-._~]{64}$/);
    expect(randomVerifier(43)).toHaveLength(43);
    expect(randomVerifier()).not.toBe(v);
  });

  it('skips biased bytes and draws more when needed', () => {
    let round = 0;
    // First draw: only bytes ≥ 198 (rejected) except one; then zeros.
    const v = randomVerifier(3, (n) => (round++ === 0 ? new Uint8Array([255, 0, 250]) : new Uint8Array(n)));
    expect(v).toBe('AAA');
  });

  it('computes the S256 challenge of the RFC 7636 example', async () => {
    // RFC 7636, Appendix B.
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('builds the authorize address with read access to activities only', () => {
    const url = new URL(
      authorizeUrl({ clientId: 'c1', redirectUri: 'https://x.test/app/', state: 's', challenge: 'ch' }),
    );
    expect(url.origin + url.pathname).toBe('https://intervals.icu/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'c1',
      redirect_uri: 'https://x.test/app/',
      scope: 'ACTIVITY:READ',
      state: 's',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    });
    expect(SCOPE).not.toMatch(/WELLNESS|WRITE/);
  });
});

describe('token exchange and revoke', () => {
  it('posts code and verifier without a client secret', async () => {
    const s = stub(() => json({ access_token: 'tok', scope: 'ACTIVITY:READ', athlete: { id: '1', name: 'Alex' } }));
    expect(await exchangeCode({ clientId: 'c1', code: 'abc', verifier: 'v' }, s.fn)).toEqual({
      accessToken: 'tok',
      athleteName: 'Alex',
      scope: 'ACTIVITY:READ',
    });
    expect(s.calls[0]!.url).toBe(TOKEN_URL);
    expect(s.calls[0]!.init?.method).toBe('POST');
    const body = s.calls[0]!.init?.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({ client_id: 'c1', code: 'abc', code_verifier: 'v' });
  });

  it('fails clearly on refusal, a missing token or no network', async () => {
    await expect(
      exchangeCode({ clientId: 'c', code: 'x', verifier: 'v' }, stub(() => json({}, 400)).fn),
    ).rejects.toMatchObject({
      reason: 'unauthorized',
    });
    await expect(
      exchangeCode({ clientId: 'c', code: 'x', verifier: 'v' }, stub(() => json({ scope: 'x' })).fn),
    ).rejects.toMatchObject({
      reason: 'bad-response',
    });
    const down = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    await expect(exchangeCode({ clientId: 'c', code: 'x', verifier: 'v' }, down)).rejects.toMatchObject({
      reason: 'network',
    });
    // A name that is not text is left empty.
    expect(
      (await exchangeCode({ clientId: 'c', code: 'x', verifier: 'v' }, stub(() => json({ access_token: 't' })).fn))
        .athleteName,
    ).toBe('');
  });

  it('withdraws access with the bearer token and reports failure without throwing', async () => {
    const s = stub(() => new Response(null, { status: 200 }));
    expect(await revoke('tok', s.fn)).toBe(true);
    expect(s.calls[0]!.url).toBe(REVOKE_URL);
    expect(s.calls[0]!.init?.method).toBe('DELETE');
    expect((s.calls[0]!.init?.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(await revoke('tok', stub(() => new Response(null, { status: 500 })).fn)).toBe(false);
    const down = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect(await revoke('tok', down)).toBe(false);
  });
});

describe('activities', () => {
  it('reads the distance in kilometres when asked to, and nothing from an indoor 0', async () => {
    const s = stub(() => json([activity({ distance: 18240.6 }), activity({ id: 'i2', distance: 0 })]));
    const p = { accessToken: 'tok', from: '2026-11-09', to: '2026-12-09', distance: true };
    const page = await fetchActivities(p, s.fn);
    expect(new URL(s.calls[0]!.url).searchParams.get('fields')).toContain('distance');
    expect(page.activities.map((a) => a.distanceKm)).toEqual([18.24, undefined]);
  });

  it('asks for one date range and only the fields it needs', async () => {
    const s = stub(() => json([activity()]));
    const page = await fetchActivities({ accessToken: 'tok', from: '2026-11-09', to: '2026-12-09' }, s.fn);
    const url = new URL(s.calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://intervals.icu/api/v1/athlete/0/activities');
    expect(url.searchParams.get('oldest')).toBe('2026-11-09');
    expect(url.searchParams.get('newest')).toBe('2026-12-09');
    expect(url.searchParams.get('fields')!.split(',')).toEqual(FIELDS);
    expect(FIELDS).not.toContain('average_heartrate');
    expect((s.calls[0]!.init?.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(page.activities).toEqual([
      {
        id: 'i101',
        startLocal: '2026-12-08T17:05',
        type: 'MountainBikeRide',
        durationMin: 129,
        device: 'Edge 530',
        source: 'GARMIN_CONNECT',
      },
    ]);
  });

  it('counts Strava stubs and incomplete entries as unavailable', () => {
    const page = parseActivities([
      activity(),
      { id: 'i2', source: 'STRAVA' },
      activity({ id: 'i3', source: 'STRAVA' }),
      activity({ id: undefined }),
      activity({ start_date_local: '8.12.2026' }),
      activity({ type: 7 }),
      activity({ moving_time: 0, elapsed_time: 0 }),
      null,
    ]);
    expect(page.activities.map((a) => a.id)).toEqual(['i101']);
    expect(page.unavailable).toBe(7);
  });

  it('falls back to elapsed time, rounds to at least a minute and drops an empty device name', () => {
    const [a] = parseActivities([
      activity({ moving_time: null, elapsed_time: 20, device_name: '  ', id: 5 }),
    ]).activities;
    expect(a).toEqual({
      id: '5',
      startLocal: '2026-12-08T17:05',
      type: 'MountainBikeRide',
      durationMin: 1,
      source: 'GARMIN_CONNECT',
    });
  });

  it('rejects an answer that is not a list', () => {
    expect(() => parseActivities({ error: 'x' })).toThrow(IntervalsError);
  });

  it('turns refusals, rate limits and outages into reasons', async () => {
    const at = (r: Response) => fetchActivities({ accessToken: 't', from: 'a', to: 'b' }, stub(() => r).fn);
    await expect(at(json({}, 401))).rejects.toMatchObject({ reason: 'unauthorized' });
    await expect(at(json({}, 403))).rejects.toMatchObject({ reason: 'unauthorized' });
    await expect(at(json({}, 429, { 'retry-after': '120' }))).rejects.toMatchObject({
      reason: 'rate-limit',
      retryAfter: 120,
    });
    await expect(at(json({}, 429))).rejects.toMatchObject({ reason: 'rate-limit', retryAfter: undefined });
    await expect(at(json({}, 500))).rejects.toMatchObject({ reason: 'bad-response' });
    const down = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    await expect(fetchActivities({ accessToken: 't', from: 'a', to: 'b' }, down)).rejects.toMatchObject({
      reason: 'network',
    });
  });
});

describe('activity types', () => {
  it('maps every listed intervals.icu type to FIT names only', () => {
    for (const fit of Object.values(INTERVALS_TO_FIT)) {
      expect(fit.sport).toMatch(/^[a-z][A-Za-z]+$/);
      expect(fit.subSport).toMatch(/^[a-z][A-Za-z]+$/);
    }
  });

  it('prefers the same sub-sport, then the generic type of the sport, first in catalogue order', () => {
    expect(matchActivityType(INTERVALS_TO_FIT.MountainBikeRide, types)?.id).toBe('mtb');
    expect(matchActivityType(INTERVALS_TO_FIT.Ride, types)?.id).toBe('cycling');
    expect(matchActivityType(INTERVALS_TO_FIT.GravelRide, types)?.id).toBe('cycling');
    expect(matchActivityType(INTERVALS_TO_FIT.Yoga, types)?.id).toBe('yoga');
    expect(matchActivityType(INTERVALS_TO_FIT.Run, types)?.id).toBe('jogging');
    expect(matchActivityType(INTERVALS_TO_FIT.OpenWaterSwim, types)?.id).toBe('swimming-open-water');
    // Training has no generic type in the catalogue: nothing is guessed.
    expect(matchActivityType({ sport: 'training', subSport: 'cardioTraining' }, types)).toBeUndefined();
    // The sports of #213 land on their own activity; nothing stands in for a sport that is not there.
    const named = (type: string) => matchActivityType(INTERVALS_TO_FIT[type], types)?.id;
    expect(['Rowing', 'VirtualRow', 'Crossfit', 'TrailRun', 'Elliptical', 'Hike', 'Tennis'].map(named)).toEqual([
      'rowing',
      'rowing-machine',
      'functional-fitness',
      'trail-running',
      'elliptical',
      'hiking',
      'tennis',
    ]);
    expect(['Golf', 'Padel', 'Kitesurf', 'Handcycle', 'Wheelchair', 'EBikeRide'].map(named)).toEqual([
      'golf',
      'padel',
      'kitesurfing',
      'handbike',
      'wheeling',
      'e-bike',
    ]);
    // "Hockey" may be on ice or on a field: the person says.
    expect(named('Hockey')).toBeUndefined();
    expect(matchActivityType(undefined, types)).toBeUndefined();
  });

  it('keeps an e-bike ride a bike ride unless the person lists the e-bike, so goals go on counting it', () => {
    const ride = (likes: string[]) =>
      toLogs(parseActivities([activity({ type: 'EBikeRide' })]).activities, 'p1', types, () => 'l', likes).logs[0]!
        .activityTypeId;
    expect(ride(['cycling'])).toBe('cycling');
    expect(ride(['cycling', 'e-bike'])).toBe('e-bike');
  });

  it('calls climbing bouldering for people who list only that (#303)', () => {
    const climb = (likes: string[]) =>
      toLogs(parseActivities([activity({ type: 'RockClimbing' })]).activities, 'p1', types, () => 'l', likes).logs[0]!
        .activityTypeId;
    expect(climb(['bouldering'])).toBe('bouldering');
    expect(climb([])).toBe('sport-climbing');
    expect(climb(['bouldering', 'sport-climbing'])).toBe('sport-climbing');
  });

  it('files a match under the wheelchair sport the person plays', () => {
    const match = (likes: string[]) =>
      matchActivityType({ sport: 'basketball', subSport: 'generic' }, types, likes)?.id;
    expect(match([])).toBe('basketball');
    expect(match(['wheelchair-basketball'])).toBe('wheelchair-basketball');
  });

  it('calls weight training that, unless the person likes another activity a watch records the same way', () => {
    const strength = (likes: string[]) =>
      toLogs(parseActivities([activity({ type: 'WeightTraining' })]).activities, 'p1', types, () => 'l', likes).logs[0]!
        .activityTypeId;
    expect(strength([])).toBe('weight-training');
    expect(strength(['mtb', 'bodyweight-circuit'])).toBe('bodyweight-circuit');
    const ride = toLogs(parseActivities([activity({ type: 'Ride' })]).activities, 'p1', types, () => 'l', ['mtb']);
    expect(ride.logs[0]!.activityTypeId).toBe('cycling');
  });

  it('makes Garmin logs with the device and other sources as intervals.icu logs, and keeps unknown types to ask about', () => {
    let n = 0;
    const page = parseActivities([
      activity(),
      activity({ id: 'i102', type: 'Run', source: 'UPLOAD', device_name: null }),
      activity({ id: 'i103', type: 'Hockey' }),
      activity({ id: 'i104', type: 'Velomobile' }),
      activity({ id: 'i105', type: 'Velomobile' }),
    ]);
    const { logs, unsorted } = toLogs(page.activities, 'p1', types, () => `log${++n}`);
    expect(logs).toEqual([
      {
        id: 'log1',
        profileId: 'p1',
        activityTypeId: 'mtb',
        start: '2026-12-08T17:05',
        durationMin: 129,
        source: 'garmin',
        sourceRef: 'intervals:i101',
        device: 'Edge 530',
      },
      {
        id: 'log2',
        profileId: 'p1',
        activityTypeId: 'jogging',
        start: '2026-12-08T17:05',
        durationMin: 129,
        source: 'intervals.icu',
        sourceRef: 'intervals:i102',
      },
    ]);
    expect(unsorted.map((u) => [u.sourceRef, u.type])).toEqual([
      ['intervals:i103', 'Hockey'],
      ['intervals:i104', 'Velomobile'],
      ['intervals:i105', 'Velomobile'],
    ]);
    expect(unsorted[0]).toMatchObject({ start: '2026-12-08T17:05', durationMin: 129, source: 'garmin' });
  });

  it('attributes Garmin data as "Garmin [device model]"', () => {
    expect(garminAttribution('Edge 530')).toBe('Garmin Edge 530');
    expect(garminAttribution('Garmin Forerunner 265')).toBe('Garmin Forerunner 265');
    expect(garminAttribution(' ')).toBe('Garmin');
    expect(garminAttribution(undefined)).toBe('Garmin');
  });
});

describe('connector', () => {
  it('declares its one host as health data and reads activities', () => {
    expect(intervalsIcu.permissions).toHaveLength(1);
    expect(intervalsIcu.permissions[0]).toMatchObject({ host: 'intervals.icu', healthData: true });
    expect(intervalsIcu.capabilities).toEqual(['read-activities']);
  });

  it('syncs only with a token and reports placeholders', async () => {
    await expect(intervalsIcu.sync({ settings: {}, from: 'a', to: 'b' })).rejects.toMatchObject({
      reason: 'unauthorized',
    });
    const real = globalThis.fetch;
    globalThis.fetch = stub(() => json([activity(), { id: 'x', source: 'STRAVA' }])).fn;
    try {
      expect(await intervalsIcu.sync({ settings: { accessToken: 't' }, from: 'a', to: 'b' })).toEqual({
        warnings: ['1 activities not available'],
      });
      globalThis.fetch = stub(() => json([activity()])).fn;
      expect(await intervalsIcu.sync({ settings: { accessToken: 't' }, from: 'a', to: 'b' })).toEqual({});
    } finally {
      globalThis.fetch = real;
    }
  });
});
