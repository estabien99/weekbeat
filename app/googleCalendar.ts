import { liveQuery } from 'dexie';
import { pausePeriods, toIsoDate, type ConnectorState, type Id, type Lang } from '../core/index.ts';
import type { CalendarEntry } from '../connectors/ical/icalWrite.ts';
import {
  GOOGLE_CALENDAR_ID,
  GoogleCalendarError,
  authorizeUrl,
  calendarExists,
  createCalendar,
  deleteCalendar,
  deleteEvent,
  putEvent,
  readAnswer,
  revoke,
  sentOf,
  toEvent,
  type GoogleReason,
  type Sent,
} from '../connectors/google-calendar/googleCalendar.ts';
import { randomVerifier } from '../connectors/intervals-icu/intervalsIcu.ts';
import { db } from './db.ts';
import { localDateTime } from './format.ts';
import { redirectUri } from './garmin.ts';
import i18n from './i18n/index.ts';
import { meHash } from './mePages.ts';
import { restingCheck } from './resting.ts';
import { sessionName } from './sessionName.ts';
import { snackEntries } from './snackEntries.ts';

/**
 * The person's Google Calendar follows the plan (#317). The plan is the source: what changes in Weekbeat is sent, what
 * changes at Google changes nothing here. Google's key works for about an hour; afterwards changes wait until the
 * person taps once (owner decision 30.12.2026: no server). Key, calendar id and what was sent stay on this device.
 */

/**
 * The public OAuth client id of Weekbeat's Google project (not a secret), from the build. Without it nothing of this
 * shows: not in builds before the project exists, nor in the Android app, where Google refuses to sign people in.
 */
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';

export const googleStateId = (profileId: Id) => `${GOOGLE_CALENDAR_ID}:${profileId}`;

export const DEFAULT_REMIND = 60;

const PENDING_KEY = 'weekbeat.google.pending';
interface Pending {
  state: string;
  profileId: Id;
  /** The page the person came from. */
  back: string;
}

/** Sends the person to Google to sign in. The first time this follows their consent on the settings card. */
export async function startGoogle(
  profileId: Id,
  now: Date,
  opts: { consent?: boolean; chooseAccount?: boolean } = {},
): Promise<void> {
  if (!GOOGLE_CLIENT_ID) throw new GoogleCalendarError('denied', 'No client id in this build');
  const id = googleStateId(profileId);
  const prev = await db.connectors.get(id);
  if (opts.consent) {
    await db.connectors.put({
      remindMin: DEFAULT_REMIND,
      ...prev,
      id,
      profileId,
      enabledAt: prev?.enabledAt ?? now.toISOString(),
      consentAt: now.toISOString(),
    });
  } else if (!prev?.consentAt) throw new GoogleCalendarError('state', 'No consent');
  const pending: Pending = { state: randomVerifier(32), profileId, back: location.hash };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  location.assign(
    authorizeUrl({
      clientId: GOOGLE_CLIENT_ID,
      redirectUri: redirectUri(),
      state: pending.state,
      chooseAccount: opts.chooseAccount,
    }),
  );
}

export type GoogleRedirect =
  { kind: 'none' } | { kind: 'connected'; profileId: Id } | { kind: 'error'; reason: GoogleReason; profileId?: Id };

/** The outcome of the last return from Google, for the settings card to show once. */
let lastRedirect: Exclude<GoogleRedirect, { kind: 'none' }> | null = null;
export const peekGoogleRedirect = () => lastRedirect;
export const clearGoogleRedirect = () => {
  lastRedirect = null;
};

function readPending(): Pending | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Pending>) : null;
    return typeof p?.state === 'string' && typeof p.profileId === 'string' && typeof p.back === 'string'
      ? (p as Pending)
      : null;
  } catch {
    return null;
  }
}

/** Finishes a sign-in when Google sent the person back. The key leaves the address at once, whatever comes of it. */
export async function finishGoogle(now: Date): Promise<GoogleRedirect> {
  const answer = readAnswer(location.hash);
  if (!answer) return { kind: 'none' };
  const pending = readPending();
  const go = (hash: string) => history.replaceState(null, '', `${location.pathname}${hash}`);
  const result = await (async (): Promise<Exclude<GoogleRedirect, { kind: 'none' }>> => {
    // Errors belong on the settings card, a success where the person was.
    go(meHash('connect'));
    if (!pending || answer.state !== pending.state) return { kind: 'error', reason: 'state' };
    const { profileId } = pending;
    if (answer.kind === 'error') return { kind: 'error', reason: 'denied', profileId };
    const id = googleStateId(profileId);
    const state = await db.connectors.get(id);
    if (!state?.consentAt) return { kind: 'error', reason: 'state', profileId };
    await db.connectors.update(id, {
      accessToken: answer.accessToken,
      tokenUntil: new Date(now.getTime() + answer.expiresInSec * 1000).toISOString(),
      auto: true,
    });
    if (pending.back.startsWith('#/')) go(pending.back);
    return { kind: 'connected', profileId };
  })();
  lastRedirect = result;
  return result;
}

/** Whether Google's key still works, with a minute to spare. */
export const canSend = (state: ConnectorState | undefined, now: Date): boolean =>
  !!state?.accessToken && !!state.tokenUntil && Date.parse(state.tokenUntil) - now.getTime() > 60_000;

interface Changes {
  put: { entry: CalendarEntry; known: boolean }[];
  remove: Id[];
  /** Long past and settled: nothing to send, only to forget here. */
  forget: Id[];
}

const FORGET_DAYS = 30;

/** What has to change at Google so that the calendar shows the plan. */
export async function googleChanges(state: ConnectorState, now: Date, lang: Lang): Promise<Changes> {
  const none: Changes = { put: [], remove: [], forget: [] };
  const profile = state.profileId ? await db.profiles.get(state.profileId) : undefined;
  if (!profile) return none;
  const [sessions, snacks, places] = await Promise.all([
    db.plannedSessions.where('profileId').equals(profile.id).toArray(),
    db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
    db.places.toArray(),
  ]);
  const nowIso = localDateTime(now);
  const today = toIsoDate(now);
  const sent = state.sent ?? {};
  const remindMin = state.remindMin ?? DEFAULT_REMIND;

  const rests = restingCheck(profile, today);
  const pauses = pausePeriods(profile, today);
  const wanted: CalendarEntry[] = [
    ...sessions
      // One that was sent and brought forward to now has started already, and still has to move.
      .filter((s) => s.status === 'accepted' && !rests(s) && (s.start > nowIso || (sent[s.id]?.start ?? '') > nowIso))
      .map((s) => {
        const place = places.find((p) => p.id === s.placeId)?.name;
        return {
          id: s.id,
          title: sessionName(s, lang),
          start: s.start.slice(0, 16),
          durationMin: s.durationMin,
          ...(place ? { place } : {}),
        };
      }),
    ...snackEntries(
      snacks.filter((s) => !pauses.some((p) => p.from <= s.on && s.on <= p.to)),
      profile.id,
      { from: today, last: '9999-12-31', nowIso },
      lang,
    ),
  ];

  const ids = new Set(wanted.map((e) => e.id));
  // Moved or let go before it was due: it must not stay, even when the old time has passed since.
  const dropped = new Set(sessions.filter((s) => s.status === 'moved' || s.status === 'skipped').map((s) => s.id));
  const old = new Date(now.getFullYear(), now.getMonth(), now.getDate() - FORGET_DAYS);
  const left = Object.entries(sent).filter(([id]) => !ids.has(id));
  const remove = left.filter(([id, s]) => s.start > nowIso || dropped.has(id)).map(([id]) => id);
  return {
    put: wanted
      .filter((e) => sent[e.id]?.sum !== sentOf(e, remindMin).sum)
      .map((entry) => ({ entry, known: entry.id in sent })),
    remove,
    forget: left.filter(([id, s]) => !remove.includes(id) && s.start < localDateTime(old)).map(([id]) => id),
  };
}

export interface GoogleStatus {
  state: ConnectorState;
  /** Sessions and breaks whose event is missing, outdated or no longer planned. */
  waiting: number;
  /** Google's key still works, so the changes go out by themselves. */
  live: boolean;
}

/** The person's connection; null when there is none. */
export async function googleStatus(profileId: Id, now: Date, lang: Lang): Promise<GoogleStatus | null> {
  const state = await db.connectors.get(googleStateId(profileId));
  if (!state?.tokenUntil) return null;
  const { put, remove } = await googleChanges(state, now, lang);
  return { state, waiting: put.length + remove.length, live: canSend(state, now) && state.auto === true };
}

/** One run after the other per connection, so two never send the same thing; across tabs where the browser can. */
const queue = new Map<string, Promise<unknown>>();
function inTurn<T>(id: string, run: () => Promise<T>): Promise<T> {
  const locked = () =>
    typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request(`weekbeat.${id}`, run) : run();
  const next = (queue.get(id) ?? Promise.resolve()).then(locked, locked) as Promise<T>;
  queue.set(id, next);
  return next;
}

/** Sends what changed. Throws a GoogleCalendarError when it can't; what was sent until then is noted. */
export function syncGoogle(profileId: Id, now: Date, fetchFn: typeof fetch = fetch): Promise<void> {
  const id = googleStateId(profileId);
  return inTurn(id, async () => {
    try {
      await send(id, now, fetchFn);
    } catch (e) {
      const reason = e instanceof GoogleCalendarError ? e.reason : undefined;
      if (reason === 'expired') await db.connectors.update(id, { accessToken: undefined });
      // Never make a new one unasked: the person may have deleted it on purpose, or used another account.
      if (reason === 'calendar-gone') await db.connectors.update(id, { auto: false });
      throw e;
    }
  });
}

async function send(id: string, now: Date, fetchFn: typeof fetch): Promise<void> {
  const state = await db.connectors.get(id);
  if (!state || !canSend(state, now)) throw new GoogleCalendarError('expired', 'Not signed in');
  const token = state.accessToken!;
  const { put, remove, forget } = await googleChanges(state, now, (i18n.resolvedLanguage ?? 'de') as Lang);

  /** Notes what Google has now; false once the person disconnected in the meantime, and then nothing more is sent. */
  const note = (change: (sent: Record<Id, Sent>) => void, more: Partial<ConnectorState> = {}) =>
    db.transaction('rw', db.connectors, async () => {
      const fresh = await db.connectors.get(id);
      if (fresh?.accessToken !== token) return false;
      const sent = { ...fresh.sent };
      change(sent);
      await db.connectors.update(id, { ...more, sent });
      return true;
    });

  let { calendarId } = state;
  if (put.length + remove.length > 0) {
    if (!calendarId) {
      calendarId = await createCalendar(token, fetchFn);
      if (!(await note(() => undefined, { calendarId }))) return;
    } else if (!(await calendarExists(token, calendarId, fetchFn))) {
      throw new GoogleCalendarError('calendar-gone', 'The calendar is not there');
    }
    const remindMin = state.remindMin ?? DEFAULT_REMIND;
    for (const gone of remove) {
      await deleteEvent(token, calendarId, gone, fetchFn);
      if (!(await note((sent) => delete sent[gone]))) return;
    }
    for (const { entry, known } of put) {
      await putEvent(token, calendarId, toEvent(entry, remindMin), known, fetchFn);
      if (!(await note((sent) => (sent[entry.id] = sentOf(entry, remindMin))))) return;
    }
  }
  await note((sent) => forget.forEach((x) => delete sent[x]), { syncedAt: now.toISOString() });
}

const connections = () => db.connectors.filter((c) => c.id.startsWith(`${GOOGLE_CALENDAR_ID}:`)).toArray();

/** Sends for everyone whose key still works. Quiet on errors: the app shows how many changes wait. */
export async function autoSyncGoogle(now: Date, fetchFn: typeof fetch = fetch): Promise<void> {
  for (const { profileId, auto } of await connections()) {
    if (!profileId || !auto) continue;
    const status = await googleStatus(profileId, now, (i18n.resolvedLanguage ?? 'de') as Lang);
    if (!status || status.waiting === 0 || !status.live) continue;
    try {
      await syncGoogle(profileId, now, fetchFn);
    } catch {
      // Offline, busy or signed out; the next change or opening tries again.
    }
  }
}

/** Several changes in a row (a new week, dragging a time) go out together. */
const SETTLE_MS = 1500;

/** Sends every change to the plan by itself while the app is open. Returns how to stop. */
export function watchGoogle(): () => void {
  if (!GOOGLE_CLIENT_ID) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void autoSyncGoogle(new Date()), SETTLE_MS);
  };
  const onShow = () => {
    if (document.visibilityState === 'visible') soon();
  };
  const watching = liveQuery(async () => {
    let waiting = 0;
    for (const state of await connections()) {
      const { put, remove } = await googleChanges(state, new Date(), (i18n.resolvedLanguage ?? 'de') as Lang);
      waiting += put.length + remove.length;
    }
    return waiting;
  }).subscribe({ next: (waiting) => waiting > 0 && soon(), error: () => undefined });
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', soon);
  return () => {
    clearTimeout(timer);
    watching.unsubscribe();
    document.removeEventListener('visibilitychange', onShow);
    window.removeEventListener('online', soon);
  };
}

/** Sends now, or goes to Google first when the key has run out; the changes then follow on the way back. */
export async function sendOrSignIn(profileId: Id, now: Date): Promise<void> {
  try {
    await syncGoogle(profileId, now);
  } catch (e) {
    if (!(e instanceof GoogleCalendarError) || e.reason !== 'expired') throw e;
    await startGoogle(profileId, now);
  }
}

export async function setGoogleRemind(profileId: Id, remindMin: number): Promise<void> {
  await db.connectors.update(googleStateId(profileId), { remindMin });
}

/** The person wants a new calendar after the old one was not found; the next sending makes it. */
export async function newGoogleCalendar(profileId: Id): Promise<void> {
  await db.connectors.update(googleStateId(profileId), { calendarId: undefined, sent: {}, auto: true });
}

/**
 * Forgets the connection and withdraws the access at Google. `withCalendar` removes the Weekbeat calendar there first
 * and throws when that fails, so the person can try again. `revoked` is false when Google did not confirm.
 */
export function disconnectGoogle(
  profileId: Id,
  withCalendar: boolean,
  fetchFn: typeof fetch = fetch,
): Promise<{ revoked: boolean }> {
  const id = googleStateId(profileId);
  // Not in the middle of sending, or an event could still arrive after it.
  return inTurn(id, async () => {
    const state = await db.connectors.get(id);
    if (withCalendar && state?.accessToken && state.calendarId) {
      await deleteCalendar(state.accessToken, state.calendarId, fetchFn);
    }
    await db.connectors.delete(id);
    return { revoked: state?.accessToken ? await revoke(state.accessToken, fetchFn) : false };
  });
}
