import i18n from './i18n/index.ts';
import {
  healthHold,
  toIsoDate,
  type ConnectorState,
  type Id,
  type Place,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import {
  HA_ID,
  hookUrl,
  newHookId,
  type HookMessage,
  type Reminder,
} from '../connectors/home-assistant/homeAssistant.ts';
import { db } from './db.ts';
import type { RelayAnswer, RelayRequest } from './haRelay.ts';
import { timeText } from './plannedTime.ts';
import { restingCheck } from './resting.ts';
import { sessionName } from './sessionName.ts';

/**
 * Reminders through the person's own Home Assistant (#318). Each person sets up their own; the app then sends the
 * sessions of the next days whenever they change, and Home Assistant reminds while Weekbeat is closed. Off until the
 * person confirmed that a test message arrived. The address and its key stay on this device and are never exported.
 */
export const DAYS_AHEAD = 14;
/** Sent again after this long although nothing changed: Home Assistant never says that it missed something. */
const RESEND_MS = 12 * 60 * 60 * 1000;

export const haStateId = (profileId: Id) => `${HA_ID}:${profileId}`;

/** The coming sessions as Home Assistant gets them, in the person's language. Nothing while the plan rests. */
export function remindersOf(
  profile: Profile,
  sessions: readonly PlannedSession[],
  places: readonly Pick<Place, 'id' | 'name'>[],
  now: Date,
): Reminder[] {
  // Not even a booked class: nothing calls to training before the doctor's OK.
  if (healthHold(profile)) return [];
  const t = i18n.getFixedT(profile.lang);
  const rests = restingCheck(profile, toIsoDate(now));
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS_AHEAD).getTime();
  return sessions
    .filter((s) => s.profileId === profile.id && s.status === 'accepted' && !rests(s))
    .map((s) => ({ s, at: new Date(s.start.slice(0, 16)) }))
    .filter(({ at }) => at > now && at.getTime() < until)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ s, at }) => {
      const when = timeText(s, t);
      const place = places.find((p) => p.id === s.placeId)?.name;
      return {
        title: sessionName(s, profile.lang),
        text: [when.charAt(0).toUpperCase() + when.slice(1), place].filter(Boolean).join(' · '),
        start: at.toISOString(),
      };
    });
}

// ---------------------------------------------------------------------------------------------------------------
// Sending, through the page that may reach the person's address (haRelay.ts)

export type Send = (url: string, message: HookMessage) => Promise<boolean>;

let relay: Promise<Window> | undefined;
/** Longer than the page itself waits. */
const ANSWER_MS = 20_000;

function openRelay(): Promise<Window> {
  relay ??= new Promise<Window>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Home Assistant';
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('message', onReady);
    };
    const onReady = (e: MessageEvent<Partial<{ ready: true }> | null>) => {
      if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data?.ready) return;
      stop();
      resolve(frame.contentWindow!);
    };
    const timer = setTimeout(() => {
      stop();
      frame.remove();
      relay = undefined;
      reject(new Error('Home Assistant: the sending page did not load'));
    }, ANSWER_MS);
    window.addEventListener('message', onReady);
    frame.src = `${import.meta.env.BASE_URL}relay.html`;
    document.body.append(frame);
  });
  return relay;
}

const throughRelay: Send = async (url, message) => {
  const target = await openRelay();
  const id = crypto.randomUUID();
  return new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      window.removeEventListener('message', onAnswer);
      resolve(ok);
    };
    const onAnswer = (e: MessageEvent<RelayAnswer | null>) => {
      if (e.origin !== location.origin || e.source !== target || !e.data || !('id' in e.data) || e.data.id !== id)
        return;
      done(e.data.ok);
    };
    const timer = setTimeout(() => done(false), ANSWER_MS);
    window.addEventListener('message', onAnswer);
    target.postMessage({ id, url, message } satisfies RelayRequest, location.origin);
  });
};

/** One after the other, so that an older list can never arrive after a newer one. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

const deliver = async (state: ConnectorState, message: HookMessage, send: Send): Promise<boolean> =>
  state.address && state.hookId ? send(hookUrl(state.address, state.hookId), message).catch(() => false) : false;

// ---------------------------------------------------------------------------------------------------------------
// Setting up

/** Keeps the address and makes the key for the automation. Nothing is sent yet. */
export async function startHomeAssistant(profileId: Id, address: string, now: Date): Promise<void> {
  const id = haStateId(profileId);
  const prev = await db.connectors.get(id);
  await db.connectors.put({
    ...prev,
    id,
    profileId,
    enabledAt: prev?.enabledAt ?? now.toISOString(),
    address,
    hookId: prev?.hookId ?? newHookId(),
  });
}

/** A message to try it out; false when the address could not be reached. */
export async function sendHaTest(profileId: Id, send: Send = throughRelay): Promise<boolean> {
  const state = await db.connectors.get(haStateId(profileId));
  const lang = (await db.profiles.get(profileId))?.lang ?? 'de';
  const t = i18n.getFixedT(lang);
  if (!state) return false;
  return inTurn(() => deliver(state, { test: true, title: 'Weekbeat', text: t('homeAssistant.testMessage') }, send));
}

/** The test message arrived: from now on the sessions are sent by themselves. */
export async function confirmHomeAssistant(profileId: Id, now: Date, send: Send = throughRelay): Promise<void> {
  await db.connectors.update(haStateId(profileId), { auto: true });
  await syncHomeAssistant(now, { send });
}

/** Everything that decides what Home Assistant should know, for everyone who is connected. */
export async function haPlans(now: Date): Promise<{ state: ConnectorState; reminders: Reminder[] }[]> {
  const states = await db.connectors.filter((c) => c.id.startsWith(`${HA_ID}:`) && c.auto === true).toArray();
  if (states.length === 0) return [];
  const [profiles, places] = await Promise.all([db.profiles.toArray(), db.places.toArray()]);
  return Promise.all(
    states.map(async (state) => {
      const profile = profiles.find((p) => p.id === state.profileId);
      if (!profile) return { state, reminders: [] };
      const sessions = await db.plannedSessions.where('profileId').equals(profile.id).toArray();
      return { state, reminders: remindersOf(profile, sessions, places, now) };
    }),
  );
}

/** Sends the coming sessions where they changed, or everywhere with `force`. Never throws; the card shows a failure. */
export function syncHomeAssistant(
  now: Date,
  { force = false, send = throughRelay }: { force?: boolean; send?: Send } = {},
): Promise<void> {
  return inTurn(async () => {
    for (const { state, reminders } of await haPlans(now)) {
      const sentList = JSON.stringify(reminders);
      const age = state.syncedAt ? now.getTime() - Date.parse(state.syncedAt) : Infinity;
      if (!force && !state.sendFailed && state.sentList === sentList && age >= 0 && age < RESEND_MS) continue;
      const ok = await deliver(state, { sessions: reminders }, send);
      // Does nothing when the person disconnected meanwhile.
      await db.connectors.update(
        state.id,
        ok ? { sentList, syncedAt: now.toISOString(), sendFailed: undefined } : { sendFailed: true },
      );
    }
  });
}

/**
 * Forgets the connection and empties the list in Home Assistant, so that nothing reminds any more. False when Home
 * Assistant could not be reached: then the last sessions stay there.
 */
export async function disconnectHomeAssistant(profileId: Id, send: Send = throughRelay): Promise<boolean> {
  const state = await db.connectors.get(haStateId(profileId));
  await db.connectors.delete(haStateId(profileId));
  return state ? emptyHaLists([state], send) : true;
}

/** Empties the lists of connections that are off the device already; false when one could not be reached. */
export async function emptyHaLists(states: readonly ConnectorState[], send: Send = throughRelay): Promise<boolean> {
  const mine = states.filter((s) => s.id.startsWith(`${HA_ID}:`) && s.syncedAt);
  const done = await Promise.all(mine.map((s) => inTurn(() => deliver(s, { sessions: [] }, send))));
  return done.every(Boolean);
}
