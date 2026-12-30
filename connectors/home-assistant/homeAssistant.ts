import type { Connector } from '../types.ts';

/**
 * Reminders through the person's own Home Assistant (issue #318, concept doc → "Connectors": smart home, 0.3).
 *
 * Weekbeat cannot remind anyone while it is closed, so Home Assistant does it: an automation from the blueprints in
 * `home-assistant/` takes the coming sessions through a webhook, keeps them in a to-do list and sends the message.
 *
 * Why a webhook and not the REST API with an access token (owner decision 30.12.2026): a long-lived token opens the
 * whole home, the webhook only changes these reminders. Checked 30.12.2026 with Home Assistant 2026.2.3: the webhook
 * answers cross-origin requests from any website, the REST API only from origins in the person's
 * `cors_allowed_origins`. Home Assistant answers 200 for unknown webhooks too, so the app cannot tell whether
 * something arrived: the person confirms a test message once.
 */
export const HA_ID = 'home-assistant';
export const HOOK_PREFIX = 'weekbeat-';

/** Import links (My Home Assistant opens the person's own Home Assistant); one blueprint per language. */
const REPO = 'https://github.com/estabien99/weekbeat/blob/main/home-assistant';
export const BLUEPRINT = {
  de: `${REPO}/weekbeat-erinnerungen.yaml`,
  en: `${REPO}/weekbeat-reminders.yaml`,
} as const;
export const importLink = (lang: 'de' | 'en') =>
  `https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=${encodeURIComponent(BLUEPRINT[lang])}`;
export const NEW_LIST_LINK = 'https://my.home-assistant.io/redirect/config_flow_start/?domain=local_todo';

/** 128 random bits: whoever knows the address can change the reminders, so nobody may guess it. */
export function newHookId(random: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  return HOOK_PREFIX + [...random].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Names and numbers that only exist in a home network; there, Home Assistant usually has no https. */
function isHomeHost(host: string): boolean {
  if (/^(localhost|[^.:[\]]+)$/.test(host) || /\.(local|lan|home|internal|home\.arpa|fritz\.box)$/.test(host))
    return true;
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (!ip) return /^\[f[cd]/.test(host);
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export type AddressResult = { address: string; home: boolean } | { error: 'invalid' | 'insecure' };

/**
 * The origin of what the person typed or copied from the browser ("homeassistant.local:8123", a page's full address).
 * Outside the home network only https, since the sessions would be readable on the way.
 */
export function parseAddress(text: string): AddressResult {
  const typed = text.trim();
  const bare = !/^[a-z][a-z\d+.-]*:\/\//i.test(typed);
  let url: URL;
  try {
    url = new URL(bare ? `http://${typed}` : typed);
  } catch {
    return { error: 'invalid' };
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password) return { error: 'invalid' };
  const home = isHomeHost(url.hostname);
  if (bare && !home) url = new URL(`https://${typed}`);
  if (url.protocol === 'http:' && !home) return { error: 'insecure' };
  return { address: url.origin, home: url.protocol === 'http:' };
}

export const hookUrl = (address: string, hookId: string) => `${address}/api/webhook/${hookId}`;

/** Only addresses made by `hookUrl`: the page that sends takes nothing else. */
export function isHookUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return hookUrl(url.origin, url.pathname.split('/').pop()!) === value && /\/weekbeat-[0-9a-f]{32}$/.test(value);
  } catch {
    return false;
  }
}

export interface Reminder {
  title: string;
  /** Time and place, one line. */
  text: string;
  /** With time zone, so Home Assistant's own setting does not matter. */
  start: string;
}

/** What the blueprints understand: the whole list each time, or a message to try it out. */
export type HookMessage = { sessions: Reminder[] } | { test: true; title: string; text: string };

/** Sends one message. Resolves once Home Assistant answered, which does not say that the webhook exists. */
export async function postHook(
  url: string,
  message: HookMessage,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<void> {
  if (!isHookUrl(url)) throw new Error('Home Assistant: not a Weekbeat webhook');
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
    // Chromium asks the person before a website may reach the home network, and then allows http there
    // (https://developer.chrome.com/blog/local-network-access). Other browsers ignore it.
    ...(url.startsWith('http:')
      ? { targetAddressSpace: /^http:\/\/(localhost|127\.)/.test(url) ? 'loopback' : 'local' }
      : {}),
  } as RequestInit);
  if (!res.ok) throw new Error(`Home Assistant: HTTP ${res.status}`);
}

export const homeAssistant: Connector = {
  id: HA_ID,
  name: 'Home Assistant',
  kind: 'smart-home',
  since: '0.3',
  capabilities: ['send-reminders'],
  settings: [
    {
      key: 'address',
      label: { de: 'Adresse deines Home Assistant', en: 'Address of your Home Assistant' },
      type: 'url',
      required: true,
    },
  ],
  permissions: [
    {
      // The person's own address, entered in the settings.
      host: 'Home Assistant',
      sends: {
        de: 'Name, Beginn und Ort deiner geplanten Einheiten der nächsten 14 Tage. Keine Personennamen, keine Ergebnisse, keine Gesundheitsangaben.',
        en: 'Name, start and place of your planned sessions for the next 14 days. No names of people, no results, no health details.',
      },
      healthData: false,
    },
  ],
  // It only receives; nothing comes back.
  sync: () => Promise.resolve({}),
};
