import type { ActivityType, Id, LoggedActivity, UnsortedRecording } from '../../core/index.ts';
import type { Connector, SyncContext, SyncResult } from '../types.ts';

/**
 * Garmin activities via intervals.icu (issue #128, concept doc → "Connectors": Garmin via intervals.icu, 0.2).
 * intervals.icu syncs with Garmin Connect officially; Weekbeat reads the person's completed activities from its REST
 * API (https://intervals.icu/api/v1/docs) and turns them into logs that merge with check-ins and manual logs.
 *
 * Sign-in (owner decision 09.12.2026): OAuth as a public client with PKCE, straight from the browser. intervals.icu's
 * API Terms (effective 31.12.2026, https://www.intervals.icu/api-terms/, 3.1) require OAuth for apps used by more
 * than one person instead of personal API keys; public clients with PKCE need no client secret, so no server
 * (https://forum.intervals.icu/t/intervals-icu-oauth-support/2759). Checked 09.12.2026: the API and the token
 * endpoint answer cross-origin requests (CORS).
 *
 * Privacy: activities are health data (GDPR Art. 9); the app asks for consent before the first sync. Only the
 * fields below are requested (no GPS, heart rate, power or wellness data). The token stays on the device
 * (`connectors` table, never exported, never logged).
 */
export const INTERVALS_ID = 'intervals-icu';
export const INTERVALS_HOST = 'intervals.icu';
export const INTERVALS_ORIGIN = `https://${INTERVALS_HOST}`;
export const AUTHORIZE_URL = `${INTERVALS_ORIGIN}/oauth/authorize`;
export const TOKEN_URL = `${INTERVALS_ORIGIN}/api/oauth/token`;
export const REVOKE_URL = `${INTERVALS_ORIGIN}/api/v1/disconnect-app`;
/** Completed activities only, read-only. Wellness (sleep, HRV, …) is not requested: owner decision first. */
export const SCOPE = 'ACTIVITY:READ';
/** The fields read from each activity; nothing else is requested. */
export const FIELDS = ['id', 'start_date_local', 'type', 'moving_time', 'elapsed_time', 'device_name', 'source'];
/** Read as well once the person agreed to it (#210). */
export const DISTANCE_FIELD = 'distance';

/** `LoggedActivity.source` of activities that came from Garmin Connect; others from intervals.icu keep this one. */
export const GARMIN_SOURCE = 'garmin';
export const INTERVALS_SOURCE = 'intervals.icu';
/** `sourceRef` prefix: the intervals.icu activity id, so a second sync doesn't log an activity twice. */
export const REF_PREFIX = 'intervals:';

export class IntervalsError extends Error {
  constructor(
    public readonly reason: 'denied' | 'state' | 'unauthorized' | 'rate-limit' | 'network' | 'bad-response',
    message: string,
    /** Seconds to wait (HTTP 429 Retry-After). */
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'IntervalsError';
  }
}

type FetchFn = typeof fetch;

// ---------------------------------------------------------------------------------------------------------------
// OAuth with PKCE (RFC 7636, S256 only)

const VERIFIER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

/** A random string of the PKCE alphabet (43–128 chars); also used for `state`. */
export function randomVerifier(length = 64, random: (n: number) => Uint8Array = randomBytes): string {
  const bytes = random(length);
  let out = '';
  // 256 % 66 ≠ 0: reject the top bytes so every char is equally likely.
  const limit = 256 - (256 % VERIFIER_CHARS.length);
  let i = 0;
  while (out.length < length) {
    if (i >= bytes.length) return out + randomVerifier(length - out.length, random);
    const b = bytes[i++]!;
    if (b < limit) out += VERIFIER_CHARS[b % VERIFIER_CHARS.length];
  }
  return out;
}

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

function base64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** BASE64URL(SHA256(verifier)) without padding. */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function authorizeUrl(p: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    scope: SCOPE,
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: 'S256',
  });
  return `${AUTHORIZE_URL}?${q.toString()}`;
}

export interface Grant {
  accessToken: string;
  /** The intervals.icu athlete's display name, to show whom the person connected. */
  athleteName: string;
  scope: string;
}

/** Exchanges the code (valid 2 minutes) for an access token; public client, so no secret. */
export async function exchangeCode(
  p: { clientId: string; code: string; verifier: string },
  fetchFn: FetchFn = fetch,
): Promise<Grant> {
  const body = new URLSearchParams({ client_id: p.clientId, code: p.code, code_verifier: p.verifier });
  let res: Response;
  try {
    res = await fetchFn(TOKEN_URL, { method: 'POST', body });
  } catch {
    throw new IntervalsError('network', 'intervals.icu could not be reached');
  }
  if (!res.ok) throw new IntervalsError('unauthorized', `Token exchange failed (HTTP ${res.status})`);
  const json = (await res.json().catch(() => null)) as {
    access_token?: unknown;
    scope?: unknown;
    athlete?: { name?: unknown };
  } | null;
  if (!json || typeof json.access_token !== 'string' || !json.access_token) {
    throw new IntervalsError('bad-response', 'No access token in the answer');
  }
  return {
    accessToken: json.access_token,
    athleteName: typeof json.athlete?.name === 'string' ? json.athlete.name : '',
    scope: typeof json.scope === 'string' ? json.scope : '',
  };
}

/** Withdraws Weekbeat's access at intervals.icu. A failure is not fatal: the token is deleted on the device anyway. */
export async function revoke(accessToken: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(REVOKE_URL, { method: 'DELETE', headers: { authorization: `Bearer ${accessToken}` } });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Activities

/** One activity as the list endpoint returns it (only the requested fields). */
export interface IntervalsActivity {
  id: string;
  startLocal: string;
  type: string;
  durationMin: number;
  distanceKm?: number;
  device?: string;
  source: string;
}

export interface ActivityPage {
  activities: IntervalsActivity[];
  /** Placeholders without data, e.g. activities synced only from Strava (not available through the API). */
  unavailable: number;
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Reads the list answer defensively: anything without an id, a local start or a type is a placeholder. */
export function parseActivities(json: unknown): ActivityPage {
  if (!Array.isArray(json)) throw new IntervalsError('bad-response', 'Expected a list of activities');
  const activities: IntervalsActivity[] = [];
  let unavailable = 0;
  for (const raw of json as Record<string, unknown>[]) {
    const id = raw?.id;
    const start = raw?.start_date_local;
    const type = raw?.type;
    const seconds = [raw?.moving_time, raw?.elapsed_time].find((v) => typeof v === 'number' && v > 0) as
      number | undefined;
    const source = typeof raw?.source === 'string' ? raw.source : '';
    if (
      source === 'STRAVA' ||
      (typeof id !== 'string' && typeof id !== 'number') ||
      typeof start !== 'string' ||
      !LOCAL.test(start) ||
      typeof type !== 'string' ||
      !seconds
    ) {
      unavailable++;
      continue;
    }
    const device = typeof raw.device_name === 'string' && raw.device_name.trim() ? raw.device_name.trim() : undefined;
    activities.push({
      id: String(id),
      startLocal: start.slice(0, 16),
      type,
      durationMin: Math.max(1, Math.round(seconds / 60)),
      // Metres in the answer; two decimals are plenty. Indoor sessions often come with 0.
      ...(typeof raw.distance === 'number' && raw.distance >= 10
        ? { distanceKm: Math.round(raw.distance / 10) / 100 }
        : {}),
      ...(device ? { device } : {}),
      source,
    });
  }
  return { activities, unavailable };
}

/** GET the person's activities between two local dates (inclusive), newest first. */
export async function fetchActivities(
  p: { accessToken: string; from: string; to: string; distance?: boolean; signal?: AbortSignal },
  fetchFn: FetchFn = fetch,
): Promise<ActivityPage> {
  const q = new URLSearchParams({
    oldest: p.from,
    newest: p.to,
    fields: [...FIELDS, ...(p.distance ? [DISTANCE_FIELD] : [])].join(','),
  });
  let res: Response;
  try {
    res = await fetchFn(`${INTERVALS_ORIGIN}/api/v1/athlete/0/activities?${q.toString()}`, {
      headers: { authorization: `Bearer ${p.accessToken}`, accept: 'application/json' },
      ...(p.signal ? { signal: p.signal } : {}),
    });
  } catch {
    throw new IntervalsError('network', 'intervals.icu could not be reached');
  }
  if (res.status === 401 || res.status === 403) {
    throw new IntervalsError('unauthorized', `Access was refused (HTTP ${res.status})`);
  }
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after'));
    throw new IntervalsError('rate-limit', 'Too many requests', Number.isFinite(wait) && wait > 0 ? wait : undefined);
  }
  if (!res.ok) throw new IntervalsError('bad-response', `HTTP ${res.status}`);
  return parseActivities(await res.json().catch(() => null));
}

// ---------------------------------------------------------------------------------------------------------------
// Activity types: intervals.icu type → FIT sport/subSport → the household's ActivityType

type Fit = { sport: string; subSport: string };

/**
 * intervals.icu activity types (enum in the OpenAPI spec, https://intervals.icu/api/v1/docs, read 09.12.2026) in FIT
 * SDK profile terms (Garmin FIT SDK 21.223, `Sport`/`SubSport` in its profile, https://developer.garmin.com/fit/;
 * every name checked against the SDK's profile on 09.12.2026, the sports of #280 on 29.12.2026). The core
 * only knows FIT (ActivityType.mapping.fit); types not listed here are asked about, never guessed.
 */
export const INTERVALS_TO_FIT: Readonly<Record<string, Fit>> = {
  Ride: { sport: 'cycling', subSport: 'generic' },
  MountainBikeRide: { sport: 'cycling', subSport: 'mountain' },
  EMountainBikeRide: { sport: 'cycling', subSport: 'eBikeMountain' },
  GravelRide: { sport: 'cycling', subSport: 'gravelCycling' },
  EBikeRide: { sport: 'cycling', subSport: 'eBikeFitness' },
  VirtualRide: { sport: 'cycling', subSport: 'virtualActivity' },
  TrackRide: { sport: 'cycling', subSport: 'trackCycling' },
  Cyclocross: { sport: 'cycling', subSport: 'cyclocross' },
  Run: { sport: 'running', subSport: 'generic' },
  TrailRun: { sport: 'running', subSport: 'trail' },
  VirtualRun: { sport: 'running', subSport: 'virtualActivity' },
  Walk: { sport: 'walking', subSport: 'generic' },
  Hike: { sport: 'hiking', subSport: 'generic' },
  Swim: { sport: 'swimming', subSport: 'lapSwimming' },
  OpenWaterSwim: { sport: 'swimming', subSport: 'openWater' },
  WeightTraining: { sport: 'training', subSport: 'strengthTraining' },
  Yoga: { sport: 'training', subSport: 'yoga' },
  Pilates: { sport: 'fitnessEquipment', subSport: 'pilates' },
  HighIntensityIntervalTraining: { sport: 'training', subSport: 'hiit' },
  StairStepper: { sport: 'fitnessEquipment', subSport: 'stairClimbing' },
  Elliptical: { sport: 'fitnessEquipment', subSport: 'elliptical' },
  Rowing: { sport: 'rowing', subSport: 'generic' },
  VirtualRow: { sport: 'fitnessEquipment', subSport: 'indoorRowing' },
  Crossfit: { sport: 'hiit', subSport: 'generic' },
  RockClimbing: { sport: 'rockClimbing', subSport: 'indoorClimbing' },
  InlineSkate: { sport: 'inlineSkating', subSport: 'generic' },
  Tennis: { sport: 'tennis', subSport: 'generic' },
  Badminton: { sport: 'racket', subSport: 'badminton' },
  Squash: { sport: 'racket', subSport: 'squash' },
  TableTennis: { sport: 'racket', subSport: 'tableTennis' },
  Soccer: { sport: 'soccer', subSport: 'generic' },
  NordicSki: { sport: 'crossCountrySkiing', subSport: 'generic' },
  AlpineSki: { sport: 'alpineSkiing', subSport: 'generic' },
  Snowboard: { sport: 'snowboarding', subSport: 'generic' },
  Snowshoe: { sport: 'snowshoeing', subSport: 'generic' },
  IceSkate: { sport: 'iceSkating', subSport: 'generic' },
  Kayaking: { sport: 'kayaking', subSport: 'generic' },
  Canoeing: { sport: 'kayaking', subSport: 'generic' },
  StandUpPaddling: { sport: 'standUpPaddleboarding', subSport: 'generic' },
  Surfing: { sport: 'surfing', subSport: 'generic' },
  Windsurf: { sport: 'windsurfing', subSport: 'generic' },
  Kitesurf: { sport: 'kitesurfing', subSport: 'generic' },
  Sail: { sport: 'sailing', subSport: 'generic' },
  Golf: { sport: 'golf', subSport: 'generic' },
  Padel: { sport: 'racket', subSport: 'padel' },
  Pickleball: { sport: 'racket', subSport: 'pickleball' },
  Rugby: { sport: 'rugby', subSport: 'generic' },
  Handcycle: { sport: 'cycling', subSport: 'handCycling' },
  Wheelchair: { sport: 'wheelchairPushWalk', subSport: 'generic' },
};

/** Several activities share these FIT names. Without a liked one among them, the recording is what its type says. */
const USUAL_TYPE: Readonly<Record<string, Id>> = { WeightTraining: 'weight-training' };

/**
 * The household's activity type for a FIT sport: the same sport and sub-sport first, else the same sport's generic
 * type. Among equals, what the person likes comes first (weights and bodyweight are both "strength" on a watch), then
 * `usual`, then the first in `types` order, so the result is the same every time.
 */
export function matchActivityType(
  fit: Fit | undefined,
  types: readonly ActivityType[],
  likes: readonly Id[] = [],
  usual?: Id,
): ActivityType | undefined {
  if (!fit) return undefined;
  const named = (subSport: string) => {
    const same = types.filter((t) => t.mapping.fit?.sport === fit.sport && t.mapping.fit.subSport === subSport);
    return same.find((t) => likes.includes(t.id)) ?? same.find((t) => t.id === usual) ?? same[0];
  };
  return named(fit.subSport) ?? named('generic');
}

export interface Conversion {
  logs: LoggedActivity[];
  /** Activities whose type matched no activity of the household; never guessed, the person says what they were. */
  unsorted: UnsortedRecording[];
}

/** Turns activities into logs for one person; ids come from `newId` so tests stay deterministic. */
export function toLogs(
  activities: readonly IntervalsActivity[],
  profileId: Id,
  types: readonly ActivityType[],
  newId: () => Id,
  likes: readonly Id[] = [],
): Conversion {
  const logs: LoggedActivity[] = [];
  const unsorted: UnsortedRecording[] = [];
  for (const a of activities) {
    const recording = {
      start: a.startLocal,
      durationMin: a.durationMin,
      ...(a.distanceKm !== undefined ? { distanceKm: a.distanceKm } : {}),
      source: a.source === 'GARMIN_CONNECT' ? GARMIN_SOURCE : INTERVALS_SOURCE,
      sourceRef: `${REF_PREFIX}${a.id}`,
      ...(a.device ? { device: a.device } : {}),
    };
    // An e-bike ride stays a bike ride, as before, for people who don't list the e-bike: their goals go on counting it.
    const fitType = a.type === 'EBikeRide' && !likes.includes('e-bike') ? 'Ride' : a.type;
    // intervals.icu has one word for all climbing (its API lists no bouldering, read 30.12.2026), so what the person
    // lists says which it was (#303).
    const boulders = a.type === 'RockClimbing' && likes.includes('bouldering') && !likes.includes('sport-climbing');
    const fit = boulders ? { sport: 'rockClimbing', subSport: 'bouldering' } : INTERVALS_TO_FIT[fitType];
    const type = matchActivityType(fit, types, likes, USUAL_TYPE[a.type]);
    if (type) logs.push({ id: newId(), profileId, activityTypeId: type.id, ...recording });
    else unsorted.push({ ...recording, type: a.type });
  }
  return { logs, unsorted };
}

/**
 * The attribution Garmin's API Brand Guidelines ask for wherever Garmin device data is shown: "Garmin [device
 * model]" (concept doc, #11). intervals.icu's device name may already start with "Garmin".
 */
export function garminAttribution(device: string | undefined): string {
  const d = device?.trim();
  if (!d) return 'Garmin';
  return /^garmin\b/i.test(d) ? d : `Garmin ${d}`;
}

export const intervalsIcu: Connector = {
  id: INTERVALS_ID,
  name: 'intervals.icu',
  kind: 'activities',
  since: '0.2',
  capabilities: ['read-activities'],
  // Sign-in through intervals.icu (OAuth); the token is kept on the device per person (ConnectorState).
  settings: [],
  permissions: [
    {
      host: INTERVALS_HOST,
      sends: {
        de: 'Beim Verbinden und Abrufen: der Zugangsschlüssel, den intervals.icu dafür ausgibt, und der Zeitraum. intervals.icu schickt zurück: Art, Beginn, Dauer, Kilometer und Gerät deiner Aktivitäten. Nichts aus Weekbeat wird hochgeladen.',
        en: 'When connecting and fetching: the access key intervals.icu issues for it, and the date range. intervals.icu sends back the type, start, length, distance and device of your activities. Nothing from Weekbeat is uploaded.',
      },
      healthData: true,
    },
  ],
  async sync(ctx: SyncContext): Promise<SyncResult> {
    const token = ctx.settings.accessToken;
    if (typeof token !== 'string' || !token) throw new IntervalsError('unauthorized', 'Not connected');
    const page = await fetchActivities({ accessToken: token, from: ctx.from, to: ctx.to, signal: ctx.signal });
    // Activity types live in the app; the app converts with toLogs(). The connector reports what it could not read.
    return page.unavailable > 0 ? { warnings: [`${page.unavailable} activities not available`] } : {};
  },
};
