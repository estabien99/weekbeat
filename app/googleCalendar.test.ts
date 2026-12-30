import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAll, type PlannedSession } from '../core/index.ts';
import { eventId } from '../connectors/google-calendar/googleCalendar.ts';
import { db } from './db.ts';

// The public client id comes from the build; set it before the module reads it.
vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'weekbeat-test');
// The app's texts set the page's language.
vi.stubGlobal('document', { documentElement: {} });
const google = await import('./googleCalendar.ts');
const { revokeAll } = await import('./garmin.ts');
const { autoSyncGoogle, disconnectGoogle, finishGoogle, googleStatus, newGoogleCalendar, startGoogle, syncGoogle } =
  google;

const now = new Date(2027, 0, 5, 12, 0); // Tuesday 5 Jan 2027, local time
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const ID = 'google-calendar:p1';
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const state = () => db.connectors.get(ID);
const waiting = async (at = now) => (await googleStatus('p1', at, 'en'))?.waiting;

/** A small browser: address, history and this tab's storage. */
function browser(hash = '#/woche') {
  const store = new Map<string, string>();
  const location = { origin: 'https://example.github.io', pathname: '/weekbeat/', hash, assign: vi.fn() };
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', {
    replaceState: (_: unknown, __: string, to: string) => void (location.hash = to.slice(to.indexOf('#'))),
  });
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return location;
}

/** Google with one account: calendars and their events. `fail` answers instead for a while. */
function fakeGoogle() {
  const calendars = new Map<string, Map<string, { summary: string; start: { dateTime: string } }>>();
  const g = {
    calendars,
    fail: undefined as (() => Response) | undefined,
    writes: 0,
    names: () => [...calendars.values()].flatMap((c) => [...c.values()].map((e) => e.summary)).sort(),
    fetch: (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/revoke')) return new Response(null, { status: 200 });
      if (g.fail) return g.fail();
      const method = init?.method;
      const [, cal, event] = /calendars(?:\/([^/]+))?(?:\/events)?(?:\/(\w+))?$/.exec(url)!;
      const body = init?.body ? (JSON.parse(init.body as string) as { id: string; summary: string }) : undefined;
      if (!cal) {
        const id = `cal${calendars.size + 1}`;
        calendars.set(id, new Map());
        return Response.json({ id });
      }
      const events = calendars.get(cal);
      if (!events) return new Response(null, { status: 404 });
      if (method === 'GET') return Response.json({ id: cal });
      if (!url.includes('/events')) {
        calendars.delete(cal);
        return new Response(null, { status: 204 });
      }
      g.writes++;
      if (method === 'DELETE') events.delete(event!);
      else events.set(body!.id, body as never);
      return method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
    }) as typeof fetch,
  };
  return g;
}

const session = (id: string, start: string, more: Partial<PlannedSession> = {}): PlannedSession => ({
  id,
  profileId: 'p1',
  activityTypeId: 'yoga',
  start,
  durationMin: 60,
  why: { de: 'Darum', en: 'Because' },
  status: 'accepted',
  ...more,
});

async function connected() {
  await db.connectors.put({
    id: ID,
    profileId: 'p1',
    enabledAt: now.toISOString(),
    consentAt: now.toISOString(),
    accessToken: 'key',
    tokenUntil: later(59).toISOString(),
    auto: true,
  });
}

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  google.clearGoogleRedirect();
  await db.profiles.add({ id: 'p1', name: 'Alex', goals: [], hobbies: [] } as never);
  await db.plannedSessions.bulkAdd([
    session('past', '2027-01-04T18:00'),
    session('tonight', '2027-01-05T18:00', { meet: { with: 'Kim' } }),
    session('friday', '2027-01-08T18:00', { activityTypeId: 'trail-running' }),
    session('idea', '2027-01-09T18:00', { status: 'proposed' }),
    session('other', '2027-01-08T18:00', { profileId: 'p2' }),
  ]);
});
afterEach(() => vi.unstubAllGlobals());

describe('signing in', () => {
  async function signIn(answer: (state: string) => Record<string, string>) {
    const location = browser();
    await startGoogle('p1', now, { consent: true });
    const asked = new URL(location.assign.mock.calls[0]![0] as string).searchParams;
    location.hash = `#${new URLSearchParams(answer(asked.get('state')!)).toString()}`;
    return { asked, result: await finishGoogle(now), location };
  }
  const good = (state: string) => ({ access_token: 'key', expires_in: '3600', scope: SCOPE, state });

  it('notes the consent, keeps the key on the device and goes back to where the person was', async () => {
    const { asked, result, location } = await signIn(good);
    expect(asked.get('client_id')).toBe('weekbeat-test');
    expect(asked.get('redirect_uri')).toBe('https://example.github.io/weekbeat/');
    expect(result).toEqual({ kind: 'connected', profileId: 'p1' });
    expect(location.hash).toBe('#/woche');
    expect(await state()).toMatchObject({
      consentAt: now.toISOString(),
      accessToken: 'key',
      tokenUntil: later(60).toISOString(),
      remindMin: 60,
    });
    expect(JSON.stringify(await exportAll(db))).not.toContain('"key"');
    expect(await finishGoogle(now)).toEqual({ kind: 'none' });
  });

  it('takes no key it did not ask for, and shows errors in the settings', async () => {
    const forged = await signIn(() => good('forged'));
    expect(forged.result).toMatchObject({ kind: 'error', reason: 'state' });
    expect(forged.location.hash).toBe('#/ich/verbindungen');
    const denied = await signIn((state) => ({ error: 'access_denied', state }));
    expect(denied.result).toEqual({ kind: 'error', reason: 'denied', profileId: 'p1' });
    expect((await state())?.accessToken).toBeUndefined();
    expect(await waiting()).toBeUndefined();
  });

  it('never starts without consent', async () => {
    const location = browser();
    await expect(startGoogle('p1', now)).rejects.toMatchObject({ reason: 'state' });
    expect(location.assign).not.toHaveBeenCalled();
  });
});

describe('the calendar follows the plan', () => {
  beforeEach(connected);

  it('sends what lies ahead, once, and without reasons or friends', async () => {
    const g = fakeGoogle();
    expect(await waiting()).toBe(2);
    await syncGoogle('p1', now, g.fetch);
    expect(g.names()).toEqual(['Trail running', 'Yoga']);
    expect(JSON.stringify([...g.calendars.get('cal1')!.values()])).not.toMatch(/Darum|Kim/);
    expect(await waiting()).toBe(0);
    await syncGoogle('p1', now, g.fetch);
    expect(g.writes).toBe(2);
    expect(g.calendars.size).toBe(1);
  });

  it('moves, removes and leaves alone', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    const start = (id: string) => g.calendars.get('cal1')!.get(eventId(id))?.start.dateTime;
    await db.plannedSessions.update('friday', { start: '2027-01-09T10:00' });
    await db.plannedSessions.update('tonight', { status: 'skipped' });
    // Sent the next day, when tonight is over: it was let go before it was due, so it must not stay.
    const tomorrow = later(24 * 60);
    await db.connectors.update(ID, { tokenUntil: later(25 * 60).toISOString() });
    expect(await waiting(tomorrow)).toBe(2);
    await syncGoogle('p1', tomorrow, g.fetch);
    expect(start('friday')).toBe(new Date('2027-01-09T10:00').toISOString());
    expect(start('tonight')).toBeUndefined();
    // Once it is past, neither doing it nor deleting it touches the calendar; the note of it goes after a month.
    const nextWeek = later(7 * 24 * 60);
    await db.plannedSessions.delete('friday');
    expect(await waiting(nextWeek)).toBe(0);
    const spring = later(60 * 24 * 60);
    await db.connectors.update(ID, { tokenUntil: later(61 * 24 * 60).toISOString() });
    await syncGoogle('p1', spring, g.fetch);
    expect((await state())!.sent).toEqual({});
    expect(start('friday')).toBeDefined();
  });

  it('moves one that was brought forward to right now, and then lets it rest', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    await db.plannedSessions.update('friday', { start: '2027-01-05T12:00' });
    await syncGoogle('p1', later(1), g.fetch);
    expect(g.calendars.get('cal1')!.get(eventId('friday'))!.start.dateTime).toBe(now.toISOString());
    // What was really done stays on the device.
    await db.plannedSessions.update('friday', { status: 'done', durationMin: 25 });
    expect(await waiting(later(30))).toBe(0);
  });

  it('takes a break with the plan', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    await db.profiles.update('p1', {
      pausedUntil: '2027-01-20',
      pauses: [{ from: '2027-01-05', to: '2027-01-20' }],
    });
    const paused = await waiting();
    await db.profiles.update('p1', { pausedUntil: undefined, pauses: [] });
    // The date with a friend stays; only Friday goes.
    expect(paused).toBe(1);
    expect(await waiting()).toBe(0);
  });

  it('sends everything again with another reminder', async () => {
    await syncGoogle('p1', now, fakeGoogle().fetch);
    await google.setGoogleRemind('p1', 15);
    expect(await waiting()).toBe(2);
  });

  it('two at once send nothing twice', async () => {
    const g = fakeGoogle();
    await Promise.all([syncGoogle('p1', now, g.fetch), syncGoogle('p1', now, g.fetch)]);
    expect(g.writes).toBe(2);
    expect(g.calendars.size).toBe(1);
  });
});

describe('when it can’t send', () => {
  beforeEach(connected);

  it('keeps what waits once the hour is over', async () => {
    const g = fakeGoogle();
    await autoSyncGoogle(later(60), g.fetch);
    expect(g.calendars.size).toBe(0);
    expect(await googleStatus('p1', later(60), 'en')).toMatchObject({ waiting: 2, live: false });
    await expect(syncGoogle('p1', later(60), g.fetch)).rejects.toMatchObject({ reason: 'expired' });
  });

  it('forgets a key Google refuses, and goes on where it stopped', async () => {
    const g = fakeGoogle();
    g.fail = () => new Response(null, { status: 401 });
    await expect(syncGoogle('p1', now, g.fetch)).rejects.toMatchObject({ reason: 'expired' });
    expect((await state())!.accessToken).toBeUndefined();
    await connected();
    g.fail = undefined;
    await autoSyncGoogle(now, g.fetch);
    expect(await waiting()).toBe(0);
  });

  it('stays quiet by itself when Google is out of reach', async () => {
    await autoSyncGoogle(now, () => Promise.reject(new TypeError('offline')));
    expect(await waiting()).toBe(2);
  });

  it('makes no new calendar unasked when its own is gone', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    g.calendars.clear();
    await db.plannedSessions.update('friday', { start: '2027-01-08T19:00' });
    await autoSyncGoogle(now, g.fetch);
    expect(await googleStatus('p1', now, 'en')).toMatchObject({ live: false, state: { auto: false } });
    await autoSyncGoogle(now, g.fetch);
    expect(g.calendars.size).toBe(0);
    await newGoogleCalendar('p1');
    await syncGoogle('p1', now, g.fetch);
    expect(g.names()).toEqual(['Trail running', 'Yoga']);
  });
});

describe('disconnecting', () => {
  beforeEach(connected);

  it('leaves the calendar, or removes it when asked', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    expect(await disconnectGoogle('p1', false, g.fetch)).toEqual({ revoked: true });
    expect(await state()).toBeUndefined();
    expect(g.calendars.size).toBe(1);

    await connected();
    await syncGoogle('p1', now, g.fetch);
    await disconnectGoogle('p1', true, g.fetch);
    expect([...g.calendars.keys()]).toEqual(['cal1']);
  });

  it('stays connected when the calendar could not be removed', async () => {
    const g = fakeGoogle();
    await syncGoogle('p1', now, g.fetch);
    await expect(disconnectGoogle('p1', true, () => Promise.reject(new TypeError('offline')))).rejects.toMatchObject({
      reason: 'network',
    });
    expect(await state()).toBeDefined();
  });

  it('sends Google’s key to Google only when everything goes', async () => {
    const asked: { host: string; sent: string }[] = [];
    const states = [(await state())!, { id: 'intervals-icu:p1', enabledAt: '', accessToken: 'other' }];
    const unrevoked = await revokeAll(states, ((url: string, init?: RequestInit) => {
      asked.push({ host: new URL(url).host, sent: JSON.stringify([String(init?.body), init?.headers]) });
      return Promise.reject(new TypeError('offline'));
    }) as typeof fetch);
    expect(unrevoked).toBe(1);
    const withKey = asked.filter(({ sent }) => sent.includes('token=key') || sent.includes('Bearer key'));
    expect(withKey.map(({ host }) => host)).toEqual(['oauth2.googleapis.com']);
  });
});
