import { useLiveQuery } from 'dexie-react-hooks';
import {
  challengeBadges,
  toIsoDate,
  weekOf,
  type LoggedActivity,
  type PlannedSession,
  type PlannedSnack,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';
import { loadJourneyData } from './journeyData.ts';

export const TRACK_HASH = '#/track';

export interface TrackData {
  /** The person's household partners when it plays together; empty otherwise. */
  partners: Profile[];
  logs: LoggedActivity[];
  planned: PlannedSession[];
  sets: PracticeSet[];
  /** From today on: a snack that did not happen is simply gone. */
  snacks: PlannedSnack[];
}

/** The people whose notes a person may hear: the rest of the household when it plays together, else nobody. */
export async function partnersOf(profile: Profile): Promise<Profile[]> {
  const household = await db.households.get(profile.householdId);
  if (household?.gameMode !== 'cooperative') return [];
  const people = await db.profiles.where('householdId').equals(profile.householdId).toArray();
  return people.filter((p) => p.id !== profile.id);
}

/** What a week's track is made of, for the person and (playing together) the household; undefined while loading. */
export function useTrackData(profile: Profile, weekStart: string): TrackData | undefined {
  return useLiveQuery(async () => {
    const monday = new Date(`${weekStart}T12:00`);
    const end = toIsoDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7));
    const partners = await partnersOf(profile);
    const people = new Set([profile.id, ...partners.map((p) => p.id)]);
    const mine = <T extends { profileId: string }>(rows: T[]) => rows.filter((r) => people.has(r.profileId));
    const [logs, planned, sets, snacks] = await Promise.all([
      db.loggedActivities.where('start').between(weekStart, end).toArray(),
      db.plannedSessions.where('start').between(weekStart, end).toArray(),
      db.practiceSets.where('at').between(weekStart, end).toArray(),
      db.plannedSnacks.where('on').between(weekStart, end).toArray(),
    ]);
    return {
      partners,
      logs: mine(logs),
      planned: mine(planned),
      sets: mine(sets),
      snacks: mine(snacks).filter((s) => s.on >= toIsoDate(new Date())),
    };
  }, [profile.id, profile.householdId, weekStart]);
}

export const mondayIso = (d: Date): string => toIsoDate(weekOf(d)[0]!);

/** Days on which the person did a big challenge (#177): the fanfare of their track. */
export function useChallengeDays(profile: Profile, today: string): string[] {
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
  return data
    ? challengeBadges({ ...data, journeys, exercises: exerciseLibrary, today, restDays: profile.restDays }).map(
        (b) => b.earnedAt,
      )
    : [];
}
