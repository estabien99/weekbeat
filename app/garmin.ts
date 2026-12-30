import {
  addRecordedLogs,
  removeRecordedLogs,
  type ConnectorState,
  type Id,
  type UnsortedRecording,
} from '../core/index.ts';
import {
  INTERVALS_ID,
  IntervalsError,
  REF_PREFIX,
  authorizeUrl,
  codeChallenge,
  exchangeCode,
  fetchActivities,
  randomVerifier,
  revoke,
  toLogs,
} from '../connectors/intervals-icu/intervalsIcu.ts';
import { GOOGLE_CALENDAR_ID, revoke as revokeGoogle } from '../connectors/google-calendar/googleCalendar.ts';
import { COACH_RECORDING } from '../connectors/freeletics-coach/coach.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { weekStartOf } from './calendar.ts';
import { db } from './db.ts';
import { emptyHaLists } from './homeAssistant.ts';
import { meHash } from './mePages.ts';

/**
 * Garmin activities via intervals.icu in the app (#128). Each person connects their own intervals.icu account
 * (OAuth with PKCE, no secret, no server), agrees to the health-data processing first, and syncs. Activities become
 * logs (source "garmin") that merge with check-ins and manual logs. The token stays on this device.
 */

/**
 * The public OAuth client id of the Weekbeat app at intervals.icu (not a secret). Set at build time once the owner
 * has registered the app; without it the card explains that the connection is not available in this build.
 */
export const CLIENT_ID: string = (import.meta.env.VITE_INTERVALS_CLIENT_ID as string | undefined)?.trim() ?? '';

/** How far back a sync reaches: this week and the four before it. */
export const WEEKS_BACK = 4;

export const garminStateId = (profileId: Id) => `${INTERVALS_ID}:${profileId}`;

/** The sign-in in progress, kept for the round trip to intervals.icu (this tab only). */
const PENDING_KEY = 'weekbeat.intervals.pending';
interface Pending {
  state: string;
  verifier: string;
  profileId: Id;
}

/** The address intervals.icu sends the person back to: the app itself, without hash or query. */
export function redirectUri(loc: Pick<Location, 'origin' | 'pathname'> = location): string {
  return loc.origin + loc.pathname;
}

/** Records the consent and sends the person to intervals.icu to sign in and allow read access to activities. */
export async function startConnect(profileId: Id, now: Date): Promise<void> {
  if (!CLIENT_ID) throw new IntervalsError('denied', 'No client id in this build');
  const verifier = randomVerifier();
  const pending: Pending = { state: randomVerifier(32), verifier, profileId };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const prev = await db.connectors.get(garminStateId(profileId));
  await db.connectors.put({
    ...prev,
    id: garminStateId(profileId),
    profileId,
    enabledAt: prev?.enabledAt ?? now.toISOString(),
    consentAt: now.toISOString(),
    distance: true,
    auto: true,
  });
  location.assign(
    authorizeUrl({
      clientId: CLIENT_ID,
      redirectUri: redirectUri(),
      state: pending.state,
      challenge: await codeChallenge(verifier),
    }),
  );
}

export type RedirectResult =
  { kind: 'none' } | { kind: 'connected'; profileId: Id } | { kind: 'error'; reason: IntervalsError['reason'] };

/** The outcome of the last return from intervals.icu, for the Settings card to show once. */
let lastRedirect: Exclude<RedirectResult, { kind: 'none' }> | null = null;
export const peekRedirect = () => lastRedirect;
export const clearRedirect = () => {
  lastRedirect = null;
};

function readPending(): Pending | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Pending>) : null;
    return p && typeof p.state === 'string' && typeof p.verifier === 'string' && typeof p.profileId === 'string'
      ? (p as Pending)
      : null;
  } catch {
    return null;
  }
}

/**
 * Finishes a sign-in when intervals.icu sent the person back (?code=…&state=… or ?error=…). Removes the query from
 * the address in any case, so the code is never kept or bookmarked.
 */
export async function finishConnect(fetchFn: typeof fetch = fetch): Promise<RedirectResult> {
  const r = await completeRedirect(fetchFn);
  if (r.kind !== 'none') lastRedirect = r;
  return r;
}

async function completeRedirect(fetchFn: typeof fetch): Promise<RedirectResult> {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return { kind: 'none' };
  history.replaceState(null, '', `${location.pathname}${meHash('connect')}`);
  const pending = readPending();
  if (q.has('error')) return { kind: 'error', reason: 'denied' };
  if (!pending || q.get('state') !== pending.state) return { kind: 'error', reason: 'state' };
  try {
    const grant = await exchangeCode(
      { clientId: CLIENT_ID, code: q.get('code') ?? '', verifier: pending.verifier },
      fetchFn,
    );
    const id = garminStateId(pending.profileId);
    const prev = await db.connectors.get(id);
    if (!prev?.consentAt) return { kind: 'error', reason: 'state' };
    await db.connectors.put({ ...prev, accessToken: grant.accessToken, athleteName: grant.athleteName });
    return { kind: 'connected', profileId: pending.profileId };
  } catch (e) {
    return { kind: 'error', reason: e instanceof IntervalsError ? e.reason : 'network' };
  }
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface SyncSummary {
  added: number;
  /** Recordings of an unknown type that wait for the person to say what they were. */
  unsorted: number;
  /** Placeholders, e.g. activities that reached intervals.icu only through Strava. */
  unavailable: number;
}

/** How often each person's recordings were deleted: a fetch that began before must not bring them back. */
const deletions = new Map<Id, number>();

/** Fetches the person's activities of the last weeks and logs the new ones. */
export async function syncGarmin(profileId: Id, now: Date, fetchFn: typeof fetch = fetch): Promise<SyncSummary> {
  const state = await db.connectors.get(garminStateId(profileId));
  if (!state?.accessToken || !state.consentAt) throw new IntervalsError('unauthorized', 'Not connected');
  const deleted = deletions.get(profileId);
  const from = weekStartOf(now);
  from.setDate(from.getDate() - WEEKS_BACK * 7);
  let page;
  try {
    page = await fetchActivities(
      { accessToken: state.accessToken, from: localDate(from), to: localDate(now), distance: state.distance === true },
      fetchFn,
    );
  } catch (e) {
    // A withdrawn or expired access: the token is useless, so it goes; the person connects again.
    if (e instanceof IntervalsError && e.reason === 'unauthorized') {
      await db.connectors.update(state.id, { accessToken: undefined, athleteName: undefined });
    }
    throw e;
  }
  // Disconnected or deleted while it was fetching: nothing more is taken over.
  const fresh = await db.connectors.get(state.id);
  if (fresh?.accessToken !== state.accessToken || deletions.get(profileId) !== deleted)
    return { added: 0, unsorted: 0, unavailable: 0 };
  // The catalogue first (the app's activities), then any the household added, so the match is the same every time.
  const own = (await db.activityTypes.toArray()).filter((a) => !activityCatalogue.some((c) => c.id === a.id));
  const types = [...activityCatalogue, ...own];
  const likes = (await db.profiles.get(profileId))?.hobbies ?? [];
  const found = toLogs(page.activities, profileId, types, () => crypto.randomUUID(), likes);
  // What the person already sorted has a log; what they left out stays out.
  const sorted = new Set(
    (await db.loggedActivities.where('profileId').equals(profileId).toArray()).map((l) => l.sourceRef),
  );
  const leftOut = (fresh.leftOut ?? []).filter((ref) => found.unsorted.some((u) => u.sourceRef === ref));
  const unsorted = found.unsorted.filter((u) => !sorted.has(u.sourceRef) && !leftOut.includes(u.sourceRef));
  const added = await addRecordedLogs(db, found.logs, COACH_RECORDING);
  await db.connectors.update(state.id, { syncedAt: now.toISOString(), unsorted, leftOut });
  return { added, unsorted: unsorted.length, unavailable: page.unavailable };
}

/** How long the app leaves intervals.icu alone after asking by itself. */
const AUTO_MIN = 15;
/** The last try per connection, also a failed one, until the app is loaded again. */
const tried = new Map<string, number>();

/**
 * Fetches for everyone who agreed to it, when the app opens or comes back into view (#230). Quiet on errors: the
 * person asked for nothing right now, and the next opening tries again. A withdrawn access shows on Heute.
 */
export async function autoSyncGarmin(now: Date, fetchFn: typeof fetch = fetch): Promise<void> {
  const states = await db.connectors.filter((c) => c.id.startsWith(`${INTERVALS_ID}:`)).toArray();
  for (const { id, profileId, accessToken, auto, syncedAt } of states) {
    if (!profileId || !accessToken || !auto) continue;
    const last = Math.max(tried.get(id) ?? 0, syncedAt ? Date.parse(syncedAt) : 0);
    // A clock set back must not stop it for good.
    if (last <= now.getTime() && now.getTime() - last < AUTO_MIN * 60_000) continue;
    tried.set(id, now.getTime());
    try {
      await syncGarmin(profileId, now, fetchFn);
    } catch {
      // Offline, busy or withdrawn; see above.
    }
  }
}

/** Switches fetching by itself on or off; "on" is the consent to it, so it carries the date. */
export async function setAutoSync(profileId: Id, auto: boolean, now: Date): Promise<void> {
  await db.connectors.update(garminStateId(profileId), { auto, ...(auto ? { consentAt: now.toISOString() } : {}) });
}

/** What Heute has to say about the connection: it can fetch by itself now, or the access is gone. */
export function garminNews(state: ConnectorState | undefined): 'offer' | 'lapsed' | undefined {
  if (!state?.syncedAt) return undefined;
  if (state.accessToken) return state.auto === undefined ? 'offer' : undefined;
  return state.auto ? 'lapsed' : undefined;
}

/** What goes into the log; the service's own word for it does not. */
const recordingOf = ({ start, durationMin, distanceKm, source, sourceRef, device }: UnsortedRecording) => ({
  start,
  durationMin,
  ...(distanceKm === undefined ? {} : { distanceKm }),
  source,
  sourceRef,
  ...(device ? { device } : {}),
});

/** The person says what a recording was, or leaves it out (`activityTypeId` undefined). */
export async function sortRecording(
  profileId: Id,
  r: UnsortedRecording,
  activityTypeId: Id | undefined,
): Promise<void> {
  await db.transaction('rw', db.connectors, db.loggedActivities, db.plannedSessions, async () => {
    const state = await db.connectors.get(garminStateId(profileId));
    if (!state?.unsorted?.some((u) => u.sourceRef === r.sourceRef)) return;
    if (activityTypeId) {
      await addRecordedLogs(
        db,
        [{ id: crypto.randomUUID(), profileId, activityTypeId, ...recordingOf(r) }],
        COACH_RECORDING,
      );
    }
    await db.connectors.update(state.id, {
      unsorted: state.unsorted.filter((u) => u.sourceRef !== r.sourceRef),
      ...(activityTypeId ? {} : { leftOut: [...(state.leftOut ?? []), r.sourceRef] }),
    });
  });
}

/** The person agrees that kilometres are read too, on a connection made before they were (#210). */
export async function allowDistance(profileId: Id, now: Date): Promise<void> {
  await db.connectors.update(garminStateId(profileId), { distance: true, consentAt: now.toISOString() });
}

/** Withdraws access at intervals.icu and forgets the token; synced activities stay unless `deleteActivities`. */
export async function disconnectGarmin(
  profileId: Id,
  deleteActivities: boolean,
  fetchFn: typeof fetch = fetch,
): Promise<{ revoked: boolean; removed: number }> {
  const state = await db.connectors.get(garminStateId(profileId));
  const revoked = state?.accessToken ? await revoke(state.accessToken, fetchFn) : true;
  await db.connectors.delete(garminStateId(profileId));
  const removed = deleteActivities ? await removeRecordedLogs(db, profileId, REF_PREFIX) : 0;
  return { revoked, removed };
}

/**
 * Forgets the recordings that wait for an answer and stops fetching by itself, so nothing deleted comes back on its
 * own. Returns how many were waiting.
 */
export async function forgetRecordings(profileId: Id): Promise<number> {
  deletions.set(profileId, (deletions.get(profileId) ?? 0) + 1);
  const id = garminStateId(profileId);
  const waiting = (await db.connectors.get(id))?.unsorted?.length ?? 0;
  await db.connectors.update(id, { auto: false, unsorted: undefined, leftOut: undefined });
  return waiting;
}

/** Deletes what was taken over for the person, waiting recordings included, and keeps the connection. */
export async function deleteGarminActivities(profileId: Id): Promise<number> {
  const waiting = await forgetRecordings(profileId);
  return waiting + (await removeRecordedLogs(db, profileId, REF_PREFIX));
}

/** The person's connection (null when none) and how many synced activities they have. */
export async function garminStatus(profileId: Id): Promise<{ state: ConnectorState; activities: number } | null> {
  const state = await db.connectors.get(garminStateId(profileId));
  const activities = (await db.loggedActivities.where('profileId').equals(profileId).toArray()).filter((l) =>
    l.sourceRef?.startsWith(REF_PREFIX),
  ).length;
  if (!state && activities === 0) return null;
  return { state: state ?? { id: garminStateId(profileId), profileId, enabledAt: '' }, activities };
}

/**
 * After an import replaced the people on this device: forgets the connector rows of people who are gone, whom no card
 * shows any more, and withdraws their access at intervals.icu. `unrevoked` counts the ones it could not reach there.
 */
export async function dropReplacedConnections(fetchFn: typeof fetch = fetch): Promise<{ unrevoked: number }> {
  const people = new Set((await db.profiles.toArray()).map((p) => p.id));
  const gone = (await db.connectors.toArray()).filter((c) => c.profileId && !people.has(c.profileId));
  // Off the device first: closing the app while intervals.icu is slow must not leave a token behind.
  await db.connectors.bulkDelete(gone.map((c) => c.id));
  void emptyHaLists(gone);
  return { unrevoked: await revokeAll(gone, fetchFn) };
}

/**
 * Withdraws the access of connections that are off the device already; returns how many it could not reach at
 * intervals.icu. Google's keys (#317) go to Google only, and end by themselves within the hour, so they don't count.
 */
export async function revokeAll(states: readonly ConnectorState[], fetchFn: typeof fetch = fetch): Promise<number> {
  const revoked = await Promise.all(
    states.map(async (c) => {
      if (!c.accessToken) return true;
      if (c.id.startsWith(`${INTERVALS_ID}:`)) return revoke(c.accessToken, fetchFn);
      if (c.id.startsWith(`${GOOGLE_CALENDAR_ID}:`)) await revokeGoogle(c.accessToken, fetchFn);
      return true;
    }),
  );
  return revoked.filter((ok) => !ok).length;
}
