import { useLiveQuery } from 'dexie-react-hooks';
import {
  activeEnrollment,
  blockActive,
  pathById,
  type PathEnrollment,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { db } from './db.ts';

export interface PracticeData {
  blocks: PracticeBlock[];
  sets: PracticeSet[];
  /** The long path the person walks now, if any (micro paths are separate, #107). */
  enrollment?: PathEnrollment;
  /** The micro path the person walks now, if any: one long and one micro path at a time. */
  microEnrollment?: PathEnrollment;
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
    return {
      blocks,
      sets,
      walkedPathIds: [...new Set(enrollments.map((e) => e.pathId))],
      ...(microEnrollment ? { microEnrollment } : {}),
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
