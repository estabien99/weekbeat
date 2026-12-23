import { sunTimes, type Daylight, type IsoDate } from '../core/index.ts';
import { OPEN_METEO_ID } from '../connectors/open-meteo/openMeteo.ts';
import { db } from './db.ts';

/**
 * Sunrise and sunset for the planner (#134), worked out on the device; nothing is fetched or sent. The place is the
 * weather town when the person picked one. Without one, the middle of Germany stands in on devices set to German
 * time (sunset differs by up to about half an hour across the country); elsewhere daylight is left unknown.
 */
interface Spot {
  latitude: number;
  longitude: number;
}
const MIDDLE_OF_GERMANY: Spot = { latitude: 51.2, longitude: 10.4 };

export const fallbackSpot = (timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): Spot | undefined =>
  timeZone === 'Europe/Berlin' ? MIDDLE_OF_GERMANY : undefined;

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The seven days from `weekStart`; days without a sunrise or sunset are left out. */
export function daylightFor(weekStart: IsoDate, spot: Spot | undefined): Daylight[] {
  if (!spot) return [];
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${weekStart}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  }).flatMap((date) => {
    const sun = sunTimes(date, spot.latitude, spot.longitude);
    return sun ? [{ date, sunrise: hhmm(sun.sunrise), sunset: hhmm(sun.sunset) }] : [];
  });
}

export async function loadDaylight(weekStart: IsoDate): Promise<Daylight[]> {
  const location = (await db.connectors.get(OPEN_METEO_ID))?.location;
  return daylightFor(weekStart, location ?? fallbackSpot());
}
