import { useLiveQuery } from 'dexie-react-hooks';
import {
  activeEnrollment,
  blockActive,
  coopPartners,
  pathById,
  type LoggedActivity,
  type Path,
  type PathEnrollment,
  type PathKind,
  type PathInput,
  type PlannedSession,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';

export interface PracticeData {
  blocks: PracticeBlock[];
  sets: PracticeSet[];
  /** The long path the person walks now, if any (micro paths are separate, #107). */
  enrollment?: PathEnrollment;
  /** The micro path the person walks now, if any: one long and one micro path at a time. */
  microEnrollment?: PathEnrollment;
  /** The workout plan that runs, if any (#351); it goes next to both. */
  planEnrollment?: PathEnrollment;
  /** Every path the person ever walked (suggestions skip them). */
  walkedPathIds: string[];
  /** Newest block still running on `today`. */
  active?: PracticeBlock;
  /** Newest block that ended with a retest (shown as a result until a new one starts). */
  finished?: PracticeBlock;
}

/** The person's Übungsblöcke, their sets and path enrollment; undefined while loading. */
export function usePracticeData(profile: Profile, today: string): PracticeData | undefined {
  return useLiveQuery(async () => {
    const [blocks, sets, enrollments] = await Promise.all([
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.pathEnrollments.where('profileId').equals(profile.id).toArray(),
    ]);
    const newest = [...blocks].sort((a, b) => b.startOn.localeCompare(a.startOn));
    const active = newest.find((b) => blockActive(b, today));
    const finished = newest.find((b) => b.retest);
    const enrollment = activeEnrollment(enrollments, profile.id, (id) => pathById(id)?.kind);
    const microEnrollment = activeEnrollment(enrollments, profile.id, (id) => pathById(id)?.kind, 'micro');
    const planEnrollment = activeEnrollment(enrollments, profile.id, (id) => pathById(id)?.kind, 'plan');
    return {
      blocks,
      sets,
      walkedPathIds: [...new Set(enrollments.map((e) => e.pathId))],
      ...(microEnrollment ? { microEnrollment } : {}),
      ...(planEnrollment ? { planEnrollment } : {}),
      ...(enrollment ? { enrollment } : {}),
      ...(active ? { active } : {}),
      ...(!active && finished ? { finished } : {}),
    };
  }, [profile.id, today]);
}

/** Everything a path's progress is derived from besides blocks: the person's logs and planned sessions. */
export function usePathHistory(profile: Profile) {
  return useLiveQuery(async () => {
    const [logs, planned] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
    ]);
    return { logs, planned };
  }, [profile.id]);
}

/**
 * Everything a path's progress needs, for the person and their household (#107 H): co-op steps count what every
 * member did, so partners' logs, blocks and enrollments are loaded too. `coop` is true in a cooperative household
 * of two or more, where "Gemeinsam gehen" is offered.
 */
export interface PathWorld {
  logs: LoggedActivity[];
  planned: PlannedSession[];
  blocks: PracticeBlock[];
  enrollments: PathEnrollment[];
  profiles: Profile[];
  coop: boolean;
}

export function usePathWorld(profile: Profile): PathWorld | undefined {
  return useLiveQuery(async () => {
    const household = await db.households.get(profile.householdId);
    const ids = [...new Set([profile.id, ...(household?.memberIds ?? [])])];
    const [profiles, logs, planned, blocks, enrollments] = await Promise.all([
      db.profiles.bulkGet(ids),
      db.loggedActivities.where('profileId').anyOf(ids).toArray(),
      db.plannedSessions.where('profileId').anyOf(ids).toArray(),
      db.practiceBlocks.where('profileId').anyOf(ids).toArray(),
      db.pathEnrollments.where('profileId').anyOf(ids).toArray(),
    ]);
    return {
      logs,
      planned,
      blocks,
      enrollments,
      profiles: profiles.filter((p) => p !== undefined),
      coop: household?.gameMode === 'cooperative' && ids.length >= 2,
    };
  }, [profile.id, profile.householdId]);
}

/** The input of `pathProgress` for one enrollment, with its co-op partners. */
export function pathInputFor(
  world: PathWorld,
  profile: Profile,
  enrollment: PathEnrollment,
  path: Path,
  today: string,
  logs: readonly LoggedActivity[] = world.logs,
): PathInput {
  return {
    enrollment,
    path,
    profile,
    logs,
    planned: world.planned,
    catalogue: activityCatalogue,
    blocks: world.blocks,
    rules: knowledgeRules,
    today,
    exercises: exerciseLibrary,
    partners: coopPartners(enrollment, world.enrollments, world.profiles),
  };
}

/** The one that runs of a path's kind; a person walks one of each. */
export const enrolledIn = (data: PracticeData, kind: PathKind = 'long'): PathEnrollment | undefined =>
  ({ long: data.enrollment, micro: data.microEnrollment, plan: data.planEnrollment })[kind];
