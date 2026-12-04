import type { DailyWeather, IsoDate, StoredWeather, WeatherLocation } from '../core/index.ts';
import { OPEN_METEO_ID, fetchForecast } from '../connectors/open-meteo/openMeteo.ts';
import { db } from './db.ts';

/**
 * The weather connector in the app (#118): off until the person picks a town in Settings. The forecast is cached
 * on the device and fetched again at most every few hours, so opening the week does not call Open-Meteo each time.
 */

/** How long a stored forecast counts as fresh (well within the free limits: a device asks a few times a day). */
export const FRESH_MS = 3 * 60 * 60 * 1000;

export async function enableWeather(location: WeatherLocation, now: Date): Promise<void> {
  await db.transaction('rw', db.connectors, db.weather, async () => {
    await db.connectors.put({ id: OPEN_METEO_ID, enabledAt: now.toISOString(), location });
    // A forecast for another place must not stay.
    await db.weather.clear();
  });
}

export async function disableWeather(): Promise<void> {
  await db.transaction('rw', db.connectors, db.weather, async () => {
    await db.connectors.delete(OPEN_METEO_ID);
    await db.weather.clear();
  });
}

/** Stored forecast days from `from` to `to` (inclusive). */
export async function storedWeather(from: IsoDate, to: IsoDate): Promise<StoredWeather[]> {
  return db.weather.where('date').between(from, to, true, true).toArray();
}

/** Days from `from` to `to` (inclusive). */
function datesBetween(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Fetches the forecast for the days `from`…`to` that are today or later, unless every such day is stored and
 * fresh. Returns 'off' without a location, 'fresh' when nothing was needed, 'updated', or 'error' (the stored
 * forecast stays; the week works without weather).
 */
export async function refreshWeather(
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  now: Date,
  fetchFn: typeof fetch = fetch,
): Promise<'off' | 'fresh' | 'updated' | 'error'> {
  const state = await db.connectors.get(OPEN_METEO_ID);
  if (!state?.location) return 'off';
  const start = from > today ? from : today;
  if (start > to) return 'fresh';
  const stored = new Map((await storedWeather(start, to)).map((d) => [d.date, d]));
  const fresh = (d?: StoredWeather) => d !== undefined && now.getTime() - Date.parse(d.fetchedAt) < FRESH_MS;
  if (datesBetween(start, to).every((d) => fresh(stored.get(d)))) return 'fresh';
  try {
    const { weather = [] } = await fetchForecast(
      { settings: { latitude: state.location.latitude, longitude: state.location.longitude, today }, from: start, to },
      fetchFn,
    );
    const fetchedAt = now.toISOString();
    // The location may have changed while the request ran; then this forecast is for the old place.
    const still = await db.connectors.get(OPEN_METEO_ID);
    if (still?.location?.latitude !== state.location.latitude || still.location.longitude !== state.location.longitude)
      return 'fresh';
    await db.weather.bulkPut(weather.map((d: DailyWeather) => ({ ...d, source: OPEN_METEO_ID, fetchedAt })));
    return 'updated';
  } catch {
    return 'error';
  }
}
