import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAll, type PlannedSession, type Profile } from '../core/index.ts';
import type { HookMessage } from '../connectors/home-assistant/homeAssistant.ts';
import { db } from './db.ts';
import {
  confirmHomeAssistant,
  disconnectHomeAssistant,
  emptyHaLists,
  haStateId,
  remindersOf,
  sendHaTest,
  startHomeAssistant,
  syncHomeAssistant,
} from './homeAssistant.ts';

const now = new Date(2026, 11, 9, 12, 0); // Wednesday 9 Dec 2026, local time
const profile = (over: Partial<Profile> = {}) => ({ id: 'p', name: 'Alex', lang: 'de', ...over }) as Profile;
const session = (over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: 'own-1',
  profileId: 'p',
  activityTypeId: 'bouldering',
  placeId: 'hall',
  start: '2026-12-10T18:30',
  durationMin: 90,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const places = [{ id: 'hall', name: 'Boulderhalle' }];

describe('what Home Assistant gets', () => {
  it('names the session, its time and place in the language of the person', () => {
    const start = new Date(2026, 11, 10, 18, 30).toISOString();
    expect(remindersOf(profile(), [session()], places, now)).toEqual([
      { title: 'Bouldern', text: '18:30 · Boulderhalle', start },
    ]);
    expect(remindersOf(profile({ lang: 'en' }), [session({ placeId: undefined })], places, now)).toEqual([
      { title: 'Bouldering', text: '18:30', start },
    ]);
  });

  it('claims no exact time that nobody set', () => {
    const planned = session({ id: 'plan:p:2026-12-10T18:30' });
    expect(remindersOf(profile(), [planned], places, now)[0]!.text).toBe('Abends · Boulderhalle');
  });

  it('holds only what is still to come in the next 14 days, in order', () => {
    const at = (start: string, over = {}) => session({ id: start, start, ...over });
    const starts = remindersOf(
      profile(),
      [
        at('2026-12-22T18:00'),
        at('2026-12-23T00:00'),
        at('2026-12-09T12:01'),
        at('2026-12-09T12:00'),
        at('2026-12-11T08:00', { status: 'proposed' }),
        at('2026-12-11T09:00', { status: 'done' }),
        at('2026-12-11T10:00', { status: 'skipped' }),
        at('2026-12-11T11:00', { profileId: 'q' }),
      ],
      places,
      now,
    ).map((r) => r.start);
    expect(starts).toEqual([new Date(2026, 11, 9, 12, 1), new Date(2026, 11, 22, 18)].map((d) => d.toISOString()));
  });

  it('stays quiet in a pause, except for a booked class, and entirely before the doctor’s OK', () => {
    const booked = session({ id: 'b', booking: { name: 'Yoga' } as PlannedSession['booking'] });
    const titles = (p: Profile) => remindersOf(p, [session(), booked], places, now).map((r) => r.title);
    expect(titles(profile())).toHaveLength(2);
    expect(titles(profile({ pausedUntil: '2026-12-20' }))).toEqual(['Yoga']);
    expect(titles(profile({ health: { checkedOn: '2026-12-08', flagged: true } as Profile['health'] }))).toEqual([]);
  });
});

describe('the connection', () => {
  const sent: { url: string; message: HookMessage }[] = [];
  let reachable = true;
  const send = vi.fn((url: string, message: HookMessage) => {
    sent.push({ url, message });
    return Promise.resolve(reachable);
  });
  const row = () => db.connectors.get(haStateId('p'));
  const later = (h: number) => new Date(now.getTime() + h * 3_600_000);

  beforeEach(async () => {
    sent.length = 0;
    send.mockClear();
    reachable = true;
    await Promise.all([db.connectors.clear(), db.plannedSessions.clear(), db.profiles.clear(), db.places.clear()]);
    await db.profiles.add(profile());
    await db.plannedSessions.add(session());
    await startHomeAssistant('p', 'https://ha.example.org', now);
  });

  it('sends no session before the person confirmed the test', async () => {
    await syncHomeAssistant(now, { send, force: true });
    expect(sent).toEqual([]);
    expect(await sendHaTest('p', send)).toBe(true);
    expect(sent[0]!.url).toBe(`https://ha.example.org/api/webhook/${(await row())!.hookId}`);
    expect(sent[0]!.message).toMatchObject({ test: true, title: 'Weekbeat' });
    await confirmHomeAssistant('p', now, send);
    expect(sent[1]!.message).toMatchObject({ sessions: [{ title: 'Bouldern' }] });
  });

  it('keeps its key when the address is entered again', async () => {
    const before = (await row())!.hookId;
    await startHomeAssistant('p', 'https://other.example.org', now);
    expect(await row()).toMatchObject({ address: 'https://other.example.org', hookId: before });
  });

  it('sends again only after a change, a failure or half a day', async () => {
    await confirmHomeAssistant('p', now, send);
    await syncHomeAssistant(later(1), { send });
    expect(sent).toHaveLength(1);
    await db.plannedSessions.update('own-1', { start: '2026-12-11T18:30' });
    reachable = false;
    await syncHomeAssistant(later(2), { send });
    expect((await row())!.sendFailed).toBe(true);
    reachable = true;
    await syncHomeAssistant(later(3), { send });
    expect((await row())!.sendFailed).toBeUndefined();
    expect(sent).toHaveLength(3);
    await syncHomeAssistant(later(14), { send });
    expect(sent).toHaveLength(3);
    await syncHomeAssistant(later(15), { send });
    expect(sent).toHaveLength(4);
  });

  it('empties the list when the person disconnects, after anything still on its way', async () => {
    await confirmHomeAssistant('p', now, send);
    void syncHomeAssistant(now, { send, force: true });
    expect(await disconnectHomeAssistant('p', send)).toBe(true);
    expect(sent.at(-1)!.message).toEqual({ sessions: [] });
    expect(await row()).toBeUndefined();
    await syncHomeAssistant(now, { send, force: true });
    expect(sent.at(-1)!.message).toEqual({ sessions: [] });
  });

  it('says so when the list could not be emptied, and leaves other connectors alone', async () => {
    await confirmHomeAssistant('p', now, send);
    const state = (await row())!;
    reachable = false;
    expect(await emptyHaLists([state], send)).toBe(false);
    send.mockClear();
    expect(await emptyHaLists([{ id: 'open-meteo', enabledAt: '' }], send)).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('is never part of an export', async () => {
    const { hookId } = (await row())!;
    expect(JSON.stringify(await exportAll(db))).not.toContain(hookId);
  });
});
