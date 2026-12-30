import { describe, expect, it } from 'vitest';
import {
  SCOPE,
  authorizeUrl,
  calendarExists,
  createCalendar,
  deleteCalendar,
  deleteEvent,
  eventId,
  googleCalendar,
  putEvent,
  readAnswer,
  revoke,
  sentOf,
  toEvent,
} from './googleCalendar.ts';

const entry = { id: 'a1-b2', title: 'Yoga', start: '2027-01-05T18:00', durationMin: 45, place: 'Studio' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const why = (reason: string, status: number) => json({ error: { errors: [{ reason }] } }, status);

/** Answers one after the other; `null` stands for no connection. */
function answers(...list: (Response | null)[]) {
  const calls: { method?: string; url: string; init?: RequestInit }[] = [];
  const fn = ((url: string, init?: RequestInit) => {
    calls.push({ method: init?.method, url, init });
    const next = list.shift();
    return next ? Promise.resolve(next) : Promise.reject(new TypeError('offline'));
  }) as typeof fetch;
  return { fn, calls };
}

describe('signing in', () => {
  it('asks only for calendars the app made', () => {
    const q = new URL(authorizeUrl({ clientId: 'c', redirectUri: 'https://x.test/', state: 's' })).searchParams;
    expect(Object.fromEntries(q)).toEqual({
      client_id: 'c',
      redirect_uri: 'https://x.test/',
      response_type: 'token',
      scope: SCOPE,
      state: 's',
    });
    const other = authorizeUrl({ clientId: 'c', redirectUri: 'https://x.test/', state: 's', chooseAccount: true });
    expect(new URL(other).searchParams.get('prompt')).toBe('select_account');
  });

  it('reads the answer and leaves the app’s own addresses alone', () => {
    const answer = (q: Record<string, string>) => readAnswer(`#${new URLSearchParams(q).toString()}`);
    const good = { access_token: 't', expires_in: '3599', scope: `openid ${SCOPE}`, state: 's' };
    expect(answer(good)).toEqual({ kind: 'token', state: 's', accessToken: 't', expiresInSec: 3599 });
    expect(answer({ ...good, scope: 'openid' })).toEqual({ kind: 'error', state: 's' });
    expect(answer({ ...good, expires_in: 'soon' })).toEqual({ kind: 'error', state: 's' });
    expect(answer({ error: 'access_denied', state: 's' })).toEqual({ kind: 'error', state: 's' });
    for (const own of ['', '#', '#/woche', '#main', '#/x?access_token=t']) expect(readAnswer(own)).toBeUndefined();
  });
});

describe('events', () => {
  it('hold name, time, place and reminder, and an id Google takes', () => {
    const e = toEvent(entry, 30);
    expect(e).toEqual({
      id: eventId('a1-b2'),
      status: 'confirmed',
      summary: 'Yoga',
      location: 'Studio',
      description: '#weekbeat',
      start: { dateTime: new Date('2027-01-05T18:00').toISOString() },
      end: { dateTime: new Date('2027-01-05T18:45').toISOString() },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
    });
    expect(e.id).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(toEvent({ ...entry, place: undefined }, 0)).toMatchObject({ location: '', reminders: { overrides: [] } });
  });

  it('count as changed when anything Google has of them differs', () => {
    const { sum } = sentOf(entry, 60);
    expect(sentOf({ ...entry }, 60).sum).toBe(sum);
    for (const e of [{ title: 'Yin' }, { start: '2027-01-05T18:15' }, { durationMin: 30 }, { place: undefined }])
      expect(sentOf({ ...entry, ...e }, 60).sum).not.toBe(sum);
    expect(sentOf(entry, 0).sum).not.toBe(sum);
  });

  const put = async (known: boolean, ...list: (Response | null)[]) => {
    const { fn, calls } = answers(...list);
    await putEvent('t', 'cal@x', toEvent(entry, 60), known, fn);
    return calls.map((c) => c.method);
  };
  it('are added or updated, whichever Google needs', async () => {
    expect(await put(false, json({}))).toEqual(['POST']);
    expect(await put(false, json({}, 409), json({}))).toEqual(['POST', 'PUT']);
    expect(await put(true, json({}))).toEqual(['PUT']);
    expect(await put(true, json({}, 404), json({}))).toEqual(['PUT', 'POST']);
  });

  it('say why they could not be sent', async () => {
    const reason = (r: Response | null) => expect(put(true, r)).rejects;
    await reason(json({}, 401)).toMatchObject({ reason: 'expired' });
    await reason(why('insufficientPermissions', 403)).toMatchObject({ reason: 'expired' });
    await reason(why('rateLimitExceeded', 403)).toMatchObject({ reason: 'rate-limit' });
    await reason(json({}, 429)).toMatchObject({ reason: 'rate-limit' });
    await reason(new Response('oops', { status: 500 })).toMatchObject({ reason: 'bad-response' });
    await reason(null).toMatchObject({ reason: 'network' });
  });

  it('may be gone already when they are removed', async () => {
    const { fn, calls } = answers(json({}, 410));
    await deleteEvent('t', 'cal@x', 'a', fn);
    expect(calls[0]).toMatchObject({ method: 'DELETE' });
    expect(calls[0]!.url).toBe('https://www.googleapis.com/calendar/v3/calendars/cal%40x/events/61');
    expect(calls[0]!.init!.headers).toMatchObject({ authorization: 'Bearer t' });
  });
});

describe('the calendar of its own', () => {
  it('is made, looked for and removed', async () => {
    const { fn, calls } = answers(json({ id: 'cal@x' }), json({}), json({}, 404), new Response(null, { status: 204 }));
    expect(await createCalendar('t', fn)).toBe('cal@x');
    expect(calls[0]!.init!.body).toBe('{"summary":"Weekbeat"}');
    expect(await calendarExists('t', 'cal@x', fn)).toBe(true);
    expect(await calendarExists('t', 'cal@x', fn)).toBe(false);
    await deleteCalendar('t', 'cal@x', fn);
    expect(calls[3]).toMatchObject({ method: 'DELETE' });
    await expect(createCalendar('t', answers(json({})).fn)).rejects.toMatchObject({ reason: 'bad-response' });
  });
});

it('withdraws the access, and says when Google did not confirm it', async () => {
  const { fn, calls } = answers(json({}), json({ error: 'invalid_token' }, 400));
  expect(await revoke('t', fn)).toBe(true);
  expect(String(calls[0]!.init!.body)).toBe('token=t');
  expect(await revoke('t', fn)).toBe(false);
  expect(await revoke('t', fn)).toBe(false);
});

it('declares the hosts it talks to and reads nothing', async () => {
  expect(googleCalendar.permissions.map((p) => p.host)).toEqual(['www.googleapis.com', 'oauth2.googleapis.com']);
  expect(await googleCalendar.sync({ settings: {}, from: '', to: '' })).toEqual({});
});
