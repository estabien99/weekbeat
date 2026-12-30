import type { IsoDateTime } from '../../core/index.ts';
import { OWN_MARK, type CalendarEntry } from '../ical/icalWrite.ts';
import type { Connector } from '../types.ts';

/**
 * Planned sessions in the person's Google Calendar (#317, concept doc → "Connectors": Google Calendar, 0.3).
 *
 * Sign-in without a server (owner decision 30.12.2026): Google's token endpoint wants a client secret from web apps
 * even with PKCE, and a public web app can't keep one. So the access token comes straight back from the sign-in page
 * (OAuth 2.0 for client-side web applications,
 * https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow). It lasts about an hour and there is
 * no refresh token; afterwards the person taps once and Google sends them back. No Google script is loaded. Checked
 * 30.12.2026: the Calendar API and the revoke endpoint answer cross-origin requests (CORS).
 *
 * The scope covers only calendars this app made: Weekbeat can neither see nor change any other calendar.
 */
export const GOOGLE_CALENDAR_ID = 'google-calendar';
export const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const API_URL = 'https://www.googleapis.com/calendar/v3';
export const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
/** What the calendar is called at Google. */
export const CALENDAR_NAME = 'Weekbeat';

export type GoogleReason = 'denied' | 'state' | 'expired' | 'calendar-gone' | 'rate-limit' | 'network' | 'bad-response';

export class GoogleCalendarError extends Error {
  constructor(
    public readonly reason: GoogleReason,
    message: string,
  ) {
    super(message);
    this.name = 'GoogleCalendarError';
  }
}

type FetchFn = typeof fetch;

export function authorizeUrl(p: {
  clientId: string;
  redirectUri: string;
  state: string;
  /** Lets the person pick another Google account. */
  chooseAccount?: boolean;
}): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: 'token',
    scope: SCOPE,
    state: p.state,
    ...(p.chooseAccount ? { prompt: 'select_account' } : {}),
  });
  return `${AUTHORIZE_URL}?${q.toString()}`;
}

export type SignInAnswer =
  { kind: 'token'; state: string; accessToken: string; expiresInSec: number } | { kind: 'error'; state: string };

/** Reads what Google put after the `#`; undefined for the app's own addresses (`#/…`). */
export function readAnswer(hash: string): SignInAnswer | undefined {
  if (!hash.startsWith('#') || hash.startsWith('#/')) return undefined;
  const q = new URLSearchParams(hash.slice(1));
  const state = q.get('state') ?? '';
  const accessToken = q.get('access_token');
  if (!accessToken) return q.has('error') ? { kind: 'error', state } : undefined;
  const expiresInSec = Number(q.get('expires_in'));
  // The person can leave the calendar out on Google's page; then the token is of no use.
  if (!(q.get('scope') ?? '').split(' ').includes(SCOPE) || !(expiresInSec > 0)) return { kind: 'error', state };
  return { kind: 'token', state, accessToken, expiresInSec };
}

/** Google wants event ids of a–v and 0–9; the session's id as hex is always one, and the same every time. */
export const eventId = (id: string): string =>
  [...new TextEncoder().encode(id)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The event as Google gets it: nothing but name, time, place and reminder. */
export function toEvent(e: CalendarEntry, remindMin: number) {
  const start = new Date(e.start);
  return {
    id: eventId(e.id),
    // Brings back an event the person deleted, when the session changed since.
    status: 'confirmed',
    summary: e.title,
    location: e.place ?? '',
    description: OWN_MARK,
    start: { dateTime: start.toISOString() },
    end: { dateTime: new Date(start.getTime() + e.durationMin * 60_000).toISOString() },
    reminders: {
      useDefault: false,
      overrides: remindMin > 0 ? [{ method: 'popup', minutes: remindMin }] : [],
    },
  };
}

async function failure(res: Response): Promise<GoogleCalendarError> {
  const json = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: unknown }[] } } | null;
  const why = String(json?.error?.errors?.[0]?.reason ?? '');
  const text = `HTTP ${res.status} ${why}`.trim();
  if (res.status === 401 || why === 'insufficientPermissions') return new GoogleCalendarError('expired', text);
  if (res.status === 429 || /rateLimit|quota/i.test(why)) return new GoogleCalendarError('rate-limit', text);
  return new GoogleCalendarError('bad-response', text);
}

/** One request to the Calendar API; statuses in `expected` are for the caller, any other failure is thrown. */
async function request(
  accessToken: string,
  method: string,
  path: string,
  body: object | undefined,
  expected: readonly number[],
  fetchFn: FetchFn,
): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(`${API_URL}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new GoogleCalendarError('network', 'Google Calendar could not be reached');
  }
  if (!res.ok && !expected.includes(res.status)) throw await failure(res);
  return res;
}

const calendarPath = (calendarId: string) => `/calendars/${encodeURIComponent(calendarId)}`;

/** Makes the app's own calendar and returns its id. */
export async function createCalendar(accessToken: string, fetchFn: FetchFn = fetch): Promise<string> {
  const res = await request(accessToken, 'POST', '/calendars', { summary: CALENDAR_NAME }, [], fetchFn);
  const json = (await res.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof json?.id !== 'string' || !json.id) throw new GoogleCalendarError('bad-response', 'No calendar id');
  return json.id;
}

/** Whether the calendar is still there for the account that is signed in. */
export async function calendarExists(accessToken: string, calendarId: string, fetchFn: FetchFn = fetch) {
  return (await request(accessToken, 'GET', calendarPath(calendarId), undefined, [404, 410], fetchFn)).ok;
}

/** Writes an event, new or not. `known`: it was sent before, so the update is tried first. */
export async function putEvent(
  accessToken: string,
  calendarId: string,
  event: ReturnType<typeof toEvent>,
  known: boolean,
  fetchFn: FetchFn = fetch,
): Promise<void> {
  const events = `${calendarPath(calendarId)}/events`;
  const update = (expected: number[]) => request(accessToken, 'PUT', `${events}/${event.id}`, event, expected, fetchFn);
  const insert = (expected: number[]) => request(accessToken, 'POST', events, event, expected, fetchFn);
  // Not there after all, or there although nobody noted it (the app closed in between).
  if (known) {
    if (!(await update([404, 410])).ok) await insert([]);
  } else if (!(await insert([409])).ok) await update([]);
}

/** Removes an event; one that is gone already is fine. */
export async function deleteEvent(accessToken: string, calendarId: string, id: string, fetchFn: FetchFn = fetch) {
  await request(
    accessToken,
    'DELETE',
    `${calendarPath(calendarId)}/events/${eventId(id)}`,
    undefined,
    [404, 410],
    fetchFn,
  );
}

/** Removes the app's own calendar with everything in it. */
export async function deleteCalendar(accessToken: string, calendarId: string, fetchFn: FetchFn = fetch): Promise<void> {
  await request(accessToken, 'DELETE', calendarPath(calendarId), undefined, [404, 410], fetchFn);
}

/** Withdraws Weekbeat's access at Google; false when Google did not confirm it. */
export async function revoke(accessToken: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  try {
    return (await fetchFn(REVOKE_URL, { method: 'POST', body: new URLSearchParams({ token: accessToken }) })).ok;
  } catch {
    return false;
  }
}

/** What was sent for an entry: enough to see that it changed since. */
export interface Sent {
  /** Local start, YYYY-MM-DDTHH:mm. */
  start: IsoDateTime;
  /** Everything Google has of it, as text. */
  sum: string;
}

export const sentOf = (e: CalendarEntry, remindMin: number): Sent => ({
  start: e.start,
  sum: JSON.stringify([e.title, new Date(e.start).getTime(), e.durationMin, e.place ?? '', remindMin]),
});

export const googleCalendar: Connector = {
  id: GOOGLE_CALENDAR_ID,
  name: 'Google Calendar',
  kind: 'calendar',
  since: '0.3',
  capabilities: ['write-planned-sessions'],
  // Sign-in at Google (OAuth); the short-lived token is kept on the device per person (ConnectorState).
  settings: [],
  permissions: [
    {
      host: 'www.googleapis.com',
      sends: {
        de: 'Name, Beginn, Dauer und Ort deiner geplanten Einheiten und kurzen Pausen, dazu die Erinnerung. Weekbeat legt dafür einen eigenen Kalender „Weekbeat“ an und kann deine anderen Kalender weder lesen noch ändern.',
        en: 'Name, start, length and place of your planned sessions and short breaks, and the reminder. Weekbeat makes a calendar of its own called “Weekbeat” for this and can neither read nor change your other calendars.',
      },
      healthData: true,
    },
    {
      host: 'oauth2.googleapis.com',
      sends: {
        de: 'Beim Trennen: der Zugangsschlüssel, damit Google ihn sperrt.',
        en: 'When disconnecting: the access key, so that Google blocks it.',
      },
      healthData: false,
    },
  ],
  // Reads nothing; the app sends what changed (app/googleCalendar.ts).
  sync: () => Promise.resolve({}),
};
