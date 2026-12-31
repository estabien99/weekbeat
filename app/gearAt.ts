import { awayDays, mondayOf, type Equipment, type Id, type Place, type Profile, type Weekday } from '../core/index.ts';

/** The gear from home that a session can use (#357): all of it at home, none at another place or on a day away. */
export function gearAt(
  session: { start: string; placeId?: Id | undefined },
  gear: readonly Equipment[] | undefined,
  places: readonly Pick<Place, 'id' | 'kind'>[],
  profile: Pick<Profile, 'otherWeeks'> | undefined,
): readonly Equipment[] {
  if (session.placeId && places.find((p) => p.id === session.placeId)?.kind !== 'home') return [];
  const day = session.start.slice(0, 10);
  const weekday = (new Date(`${day}T12:00`).getDay() || 7) as Weekday;
  return profile && awayDays(profile, mondayOf(day)).has(weekday) ? [] : (gear ?? []);
}
