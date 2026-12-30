import type { ActivityType, IsoDate, Place, Profile } from '../model/types.ts';
import { DAY_MIN, type Interval, hhmmToMin, dateOfDay } from './time.ts';
import type { Daylight } from './types.ts';
import { needsOutdoors } from './weather.ts';

/** Daylight in the planner (#134): new outdoor rides and hikes stay between sunrise and sunset. */

const rad = (deg: number) => (deg * Math.PI) / 180;
const DAY_MS = 86_400_000;
/** Julian date of 1970-01-01T00:00Z and of the J2000 epoch. */
const JD_UNIX = 2440587.5;
const JD_2000 = 2451545;

/**
 * Sunrise and sunset by the standard sunrise equation (https://en.wikipedia.org/wiki/Sunrise_equation, sun's upper
 * edge at the horizon with refraction: -0.833°); good to a few minutes. Undefined when the sun doesn't rise or set.
 */
export function sunTimes(
  date: IsoDate,
  latitude: number,
  longitude: number,
): { sunrise: Date; sunset: Date } | undefined {
  const day = Math.round(Date.parse(`${date}T12:00:00Z`) / DAY_MS + JD_UNIX - JD_2000);
  const noon = day - longitude / 360;
  const m = 357.5291 + 0.98560028 * noon;
  const centre = 1.9148 * Math.sin(rad(m)) + 0.02 * Math.sin(rad(2 * m)) + 0.0003 * Math.sin(rad(3 * m));
  const ecliptic = m + centre + 180 + 102.9372;
  const transit = JD_2000 + noon + 0.0053 * Math.sin(rad(m)) - 0.0069 * Math.sin(rad(2 * ecliptic));
  const sinDecl = Math.sin(rad(ecliptic)) * Math.sin(rad(23.4397));
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosHour = (Math.sin(rad(-0.833)) - Math.sin(rad(latitude)) * sinDecl) / (Math.cos(rad(latitude)) * cosDecl);
  if (!(Math.abs(cosHour) <= 1)) return undefined;
  const half = Math.acos(cosHour) / (2 * Math.PI);
  const at = (jd: number) => new Date(Math.round((jd - JD_UNIX) * DAY_MS));
  return { sunrise: at(transit - half), sunset: at(transit + half) };
}

/** On foot, but on a trail. */
const TRAILS: ReadonlySet<string> = new Set(['hiking', 'day-hike', 'trekking', 'trail-running']);

/** Rides, hikes and trail runs: walking and running go on lit streets, a trail doesn't (a product choice). */
export function needsDaylight(activity: ActivityType, place: Place | undefined, profile: Profile): boolean {
  const ride = !profile.ridesInDark && activity.category === 'cycling';
  return (ride || TRAILS.has(activity.id)) && needsOutdoors(activity, place);
}

/** Light hours of day `day` (0 = Monday) in week minutes; undefined when unknown. */
export function lightHours(
  weekStart: IsoDate,
  day: number,
  daylight: readonly Daylight[] | undefined,
): Interval | undefined {
  const date = dateOfDay(weekStart, day);
  const d = daylight?.find((x) => x.date === date);
  return d && { start: day * DAY_MIN + hhmmToMin(d.sunrise), end: day * DAY_MIN + hhmmToMin(d.sunset) };
}
