import type { WeekbeatDB } from './db.ts';
import type { Id } from './types.ts';

/** What a person has planned, done and collected. Every table is either here or in `KEPT_TABLES` (tested). */
export const HISTORY_TABLES = [
  'plannedSessions',
  'loggedActivities',
  'quests',
  'badges',
  'xpEvents',
  'practiceBlocks',
  'practiceSets',
  'pathEnrollments',
  'journeyRuns',
  'plannedSnacks',
  'workoutSets',
  'stepPictures',
] as const;

/** Who somebody is, when and where they train, their training plans and connections: stays when only the history goes. */
export const KEPT_TABLES = [
  'households',
  'profiles',
  'activityTypes',
  'programmes',
  'memberships',
  'places',
  'availability',
  'customExercises',
  'connectors',
  'weather',
] as const;

/**
 * Deletes one person's history and leaves their settings, the health self-check included: a plan that rests keeps
 * resting. Stories, directions, goals that are over and answers to patterns go too, they are about the weeks that are gone.
 */
export async function clearHistory(db: WeekbeatDB, profileId: Id): Promise<void> {
  const tables = HISTORY_TABLES.map((name) => db.table(name));
  await db.transaction('rw', [...tables, db.profiles], async () => {
    for (const table of tables) await table.where('profileId').equals(profileId).delete();
    await db.profiles.update(profileId, {
      adventures: undefined,
      remixes: undefined,
      patternAnswers: undefined,
      pastAims: undefined,
    });
  });
}

/** Empties the whole database: everyone, settings and connections included. */
export async function clearAll(db: WeekbeatDB): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
}
