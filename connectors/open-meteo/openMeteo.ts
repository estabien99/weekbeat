import type { DailyWeather, IsoDate, WeatherCondition, WeatherLocation } from '../../core/index.ts';
import type { Connector, SyncContext, SyncResult } from '../types.ts';

/**
 * Open-Meteo weather forecast (issue #118, concept doc → "Connectors": Weather, context, 0.2).
 *
 * Checked 04.12.2026 on open-meteo.com:
 * - Terms (https://open-meteo.com/en/terms): the free API is for non-commercial use, "Less than 10'000 API calls
 *   per day, 5'000 per hour and 600 per minute"; "Private or non-profit websites or apps that do not have
 *   subscriptions or advertising" count as non-commercial. Limits apply per IP address, so each device asks for
 *   itself. Their API logs "may contain sensitive information such as geographical coordinates" and are deleted
 *   after 90 days: Weekbeat sends coordinates rounded to 0.1° (about 10 km), nothing else about the person.
 * - Licence (https://open-meteo.com/en/licence): API data under CC BY 4.0; "You must include a link next to any
 *   location Open-Meteo data are displayed" (ATTRIBUTION below).
 * - Docs (https://open-meteo.com/en/docs, /en/docs/geocoding-api): endpoints, daily variables and the WMO weather
 *   code table used in CONDITIONS. The API sends `access-control-allow-origin: *`, so the browser calls it directly.
 * No account and no key: the free API needs neither.
 */
export const OPEN_METEO_ID = 'open-meteo';

export const FORECAST_HOST = 'api.open-meteo.com';
export const GEOCODING_HOST = 'geocoding-api.open-meteo.com';

/** The attribution the licence asks for, shown next to every forecast. */
export const ATTRIBUTION = {
  href: 'https://open-meteo.com/',
  text: { de: 'Wetterdaten von Open-Meteo.com', en: 'Weather data by Open-Meteo.com' },
} as const;

/** Most days the free forecast API returns (docs: `forecast_days`, 0–16). */
export const MAX_FORECAST_DAYS = 16;

/** Daily variables Weekbeat asks for; nothing hourly. */
const DAILY = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
] as const;

/** Coordinates leave the device at most this precise (0.1° ≈ 11 km north–south). */
export function coarse(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * WMO weather interpretation codes as Open-Meteo's docs list them (read 04.12.2026), mapped to the core's
 * conditions. 85/86 are snow showers (snow); 95–99 are thunderstorms, with or without hail.
 */
const CONDITIONS: [number[], WeatherCondition][] = [
  [[0, 1], 'clear'],
  [[2, 3], 'cloudy'],
  [[45, 48], 'fog'],
  [[51, 53, 55, 56, 57], 'drizzle'],
  [[61, 63, 65, 66, 67], 'rain'],
  [[71, 73, 75, 77, 85, 86], 'snow'],
  [[80, 81, 82], 'showers'],
  [[95, 96, 97, 99], 'thunderstorm'],
];

export function conditionOf(code: number): WeatherCondition | undefined {
  return CONDITIONS.find(([codes]) => codes.includes(code))?.[1];
}

/** The forecast request: rounded coordinates, the daily variables and the time zone of the place. */
export function forecastUrl(location: Pick<WeatherLocation, 'latitude' | 'longitude'>, days: number): string {
  const q = new URLSearchParams({
    latitude: String(coarse(location.latitude)),
    longitude: String(coarse(location.longitude)),
    daily: DAILY.join(','),
    // "auto" resolves the time zone from the coordinates, so daily values follow the place's local days.
    timezone: 'auto',
    forecast_days: String(Math.min(Math.max(days, 1), MAX_FORECAST_DAYS)),
  });
  return `https://${FORECAST_HOST}/v1/forecast?${q.toString()}`;
}

type Num = number | null | undefined;
interface ForecastResponse {
  daily?: {
    time?: string[];
    weather_code?: Num[];
    temperature_2m_max?: Num[];
    temperature_2m_min?: Num[];
    precipitation_sum?: Num[];
    precipitation_probability_max?: Num[];
  };
}

const isDate = (s: unknown): s is IsoDate => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const num = (v: Num) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Days of a forecast response; days without a known weather code are left out (and counted as skipped). */
export function parseForecast(json: unknown): { days: DailyWeather[]; skipped: number } {
  const daily = (json as ForecastResponse | null)?.daily;
  if (!daily || !Array.isArray(daily.time)) throw new Error('Open-Meteo: response has no daily forecast');
  const days: DailyWeather[] = [];
  let skipped = 0;
  daily.time.forEach((date, i) => {
    const code = num(daily.weather_code?.[i]);
    const condition = code === undefined ? undefined : conditionOf(code);
    if (!isDate(date) || !condition) {
      skipped++;
      return;
    }
    const day: DailyWeather = { date, condition };
    const tempMaxC = num(daily.temperature_2m_max?.[i]);
    const tempMinC = num(daily.temperature_2m_min?.[i]);
    const precipitationMm = num(daily.precipitation_sum?.[i]);
    const precipitationProbability = num(daily.precipitation_probability_max?.[i]);
    if (tempMaxC !== undefined) day.tempMaxC = tempMaxC;
    if (tempMinC !== undefined) day.tempMinC = tempMinC;
    if (precipitationMm !== undefined) day.precipitationMm = precipitationMm;
    if (precipitationProbability !== undefined) day.precipitationProbability = precipitationProbability;
    days.push(day);
  });
  return { days, skipped };
}

/** The town search: what the person typed, in their language, at most `count` places. */
export function searchUrl(name: string, lang: 'de' | 'en', count = 5): string {
  const q = new URLSearchParams({ name: name.trim(), count: String(count), language: lang, format: 'json' });
  return `https://${GEOCODING_HOST}/v1/search?${q.toString()}`;
}

interface GeocodingResponse {
  results?: {
    name?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    admin1?: unknown;
    country?: unknown;
  }[];
}

/** Places of a search response, with display names and coordinates already rounded for storage. */
export function parseSearch(json: unknown): WeatherLocation[] {
  const results = (json as GeocodingResponse | null)?.results ?? [];
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const out: WeatherLocation[] = [];
  for (const r of results) {
    const name = text(r.name);
    if (!name || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') continue;
    const parts = [name, text(r.admin1), text(r.country)].filter((p, i, all) => p && all.indexOf(p) === i);
    out.push({ name: parts.join(', '), latitude: coarse(r.latitude), longitude: coarse(r.longitude) });
  }
  return out;
}

/** Days from `from` to `to` (inclusive) counted from `today`, as `forecast_days` needs them. */
export function daysNeeded(today: IsoDate, to: IsoDate): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.floor(ms / 86_400_000) + 1;
}

async function getJson(url: string, fetchFn: typeof fetch, signal?: AbortSignal): Promise<unknown> {
  // No cookies, no referrer: the request carries only what the URL says.
  const res = await fetchFn(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`Open-Meteo: HTTP ${res.status}`);
  return res.json();
}

/** Searches a town by name (the only thing sent is the typed text and the language). */
export async function searchPlaces(
  name: string,
  lang: 'de' | 'en',
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<WeatherLocation[]> {
  if (name.trim().length < 2) return [];
  return parseSearch(await getJson(searchUrl(name, lang), fetchFn, signal));
}

/**
 * The forecast for `ctx.from`…`ctx.to`. `ctx.settings` holds `latitude`, `longitude` and `today` (the device's
 * local date; the connector never reads the clock). Days beyond the free forecast range are simply not returned.
 */
export async function fetchForecast(ctx: SyncContext, fetchFn: typeof fetch = fetch): Promise<SyncResult> {
  const { latitude, longitude, today } = ctx.settings;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || typeof today !== 'string') {
    throw new Error('Open-Meteo: no weather location');
  }
  const days = daysNeeded(today, ctx.to);
  if (days < 1) return { weather: [] };
  const parsed = parseForecast(await getJson(forecastUrl({ latitude, longitude }, days), fetchFn, ctx.signal));
  const weather = parsed.days.filter((d) => d.date >= ctx.from && d.date <= ctx.to);
  return { weather, ...(parsed.skipped > 0 ? { warnings: [`${parsed.skipped} day(s) without a weather code`] } : {}) };
}

export const openMeteo: Connector = {
  id: OPEN_METEO_ID,
  name: 'Open-Meteo',
  kind: 'context',
  since: '0.2',
  capabilities: ['read-weather'],
  // The location is chosen with the town search and kept on the device (ConnectorState.location).
  settings: [],
  permissions: [
    {
      host: GEOCODING_HOST,
      sends: {
        de: 'Nur beim Suchen: der eingegebene Ortsname und die App-Sprache.',
        en: 'Only when searching: the place name you type and the app language.',
      },
      healthData: false,
    },
    {
      host: FORECAST_HOST,
      sends: {
        de: 'Die Koordinaten des gewählten Orts, auf etwa 10 km gerundet, und welche Tageswerte gebraucht werden. Keine Namen, keine Termine, keine Gesundheitsdaten.',
        en: 'The coordinates of the chosen place, rounded to about 10 km, and which daily values are needed. No names, no sessions, no health data.',
      },
      healthData: false,
    },
  ],
  sync: (ctx) => fetchForecast(ctx),
};
