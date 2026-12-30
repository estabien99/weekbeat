import type { TFunction } from 'i18next';
import {
  activeEnrollment,
  endCollectGoal,
  enrollPath,
  leavePath,
  pathById,
  planSnacks,
  plugInJourney,
  rejoinPath,
  removeSnack,
  restJourneys,
  rhythmPathOf,
  saveCollectGoal,
  setBigGoal,
  wakeJourneys,
  type I18nText,
  type Id,
  type IsoDate,
  type JourneyRun,
  type Lang,
  type PlannedSnack,
  type Profile,
} from '../core/index.ts';
import type { CrateRecord } from './crate.ts';
import { db } from './db.ts';
import type { Pad } from './mixer.ts';
import type { PathWorld } from './practiceData.ts';
import { comingSnacks } from './whenDays.ts';

/** Records that go onto the mixer with one tap; goals need numbers first, the rest has a page of its own. */
export type Pluggable = CrateRecord & { kind: 'journey' | 'routine' };
export const pluggable = (r: CrateRecord): r is Pluggable => r.kind === 'journey' || r.kind === 'routine';

/** The answer to "When?": days for the skill's open step. */
export interface Practice {
  exerciseId: Id;
  on: IsoDate[];
}

/** Takes the coming practice days of skills off the week and returns them. */
async function freeDays(profileId: Id, journeyIds: readonly Id[], today: IsoDate): Promise<PlannedSnack[]> {
  const all = await db.plannedSnacks.where('profileId').equals(profileId).toArray();
  const gone = journeyIds.flatMap((id) => comingSnacks(all, id, today));
  for (const s of gone) await removeSnack(db, s.id);
  return gone;
}
const tables = [db.profiles, db.journeyRuns, db.pathEnrollments, db.plannedSnacks];
const awake = async (profileId: Id) =>
  (await db.journeyRuns.where('profileId').equals(profileId).toArray()).filter((r) => !r.resting);
const walking = async (profileId: Id) =>
  (await db.pathEnrollments.where('profileId').equals(profileId).toArray()).filter((e) => !e.endedOn).map((e) => e.id);

/**
 * Puts a record on the mixer, a skill also on the days the person chose, all or nothing. It returns the pad and how
 * to take it back: what made room is there again, and so are its days.
 */
export async function plugIn(
  record: Pluggable,
  profileId: string,
  today: string,
  when?: Practice,
): Promise<{ pad: string; undo: () => Promise<void> }> {
  return db.transaction('rw', tables, async () => {
    const paths = await walking(profileId);
    const runs = await awake(profileId);
    let freed: PlannedSnack[] = [];
    let added: Id[] = [];
    let pad: string;
    if (record.kind === 'journey') {
      const journeyId = record.journey.id;
      await plugInJourney(db, profileId, journeyId, today, rhythmPathOf(record.journey));
      freed = await freeDays(
        profileId,
        runs.map((r) => r.journeyId).filter((id) => id !== journeyId),
        today,
      );
      if (when) {
        const ids = async () =>
          (await db.plannedSnacks.where('profileId').equals(profileId).toArray()).map((s) => s.id);
        const before = new Set(await ids());
        await planSnacks(
          db,
          profileId,
          when.on.map((on) => ({ exerciseId: when.exerciseId, on, journeyId })),
        );
        added = (await ids()).filter((id) => !before.has(id));
      }
      pad = 'skill';
    } else {
      await enrollPath(db, profileId, record.path.id, today);
      pad = record.path.kind === 'micro' ? 'breaks' : 'rhythm';
    }
    const undo = () =>
      db.transaction('rw', tables, async () => {
        for (const id of added) await removeSnack(db, id);
        if (record.kind === 'journey') {
          await restJourneys(db, profileId);
          await wakeJourneys(
            db,
            runs.map((r) => r.id),
          );
          await planSnacks(db, profileId, freed);
        }
        for (const id of await walking(profileId)) if (!paths.includes(id)) await leavePath(db, id, today);
        for (const id of paths) await rejoinPath(db, id);
      });
    return { pad, undo };
  });
}

export interface PlugContext {
  t: TFunction;
  lang: Lang;
  profile: Profile;
  world: PathWorld;
  runs: readonly JourneyRun[];
  /** What the person learns right now. */
  learning?: { id: string; name: I18nText };
  /** Practice that is planned: the days of what makes room get free. */
  snacks: readonly PlannedSnack[];
  today: IsoDate;
}

/** What else happens when the record is plugged in, said before the tap: what comes along and what makes room. */
export function plugNotes(
  record: Pluggable,
  { t, lang, profile, world, runs, learning, snacks, today }: PlugContext,
): string[] {
  const running = (kind?: 'micro') =>
    pathById(activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind, kind)?.pathId ?? '');
  if (record.kind === 'routine') {
    const now = running(record.path.kind === 'micro' ? 'micro' : undefined);
    return now ? [t('mixer.ends', { name: now.name[lang] })] : [];
  }
  const known = runs.some((r) => r.journeyId === record.journey.id);
  const brings = !known && !running() && pathById(rhythmPathOf(record.journey));
  const rests = learning && learning.id !== record.journey.id ? learning : undefined;
  return [
    ...(known ? [t('mixer.resumes')] : []),
    ...(brings ? [t('journey.withRhythm', { name: brings.name[lang] })] : []),
    ...(rests ? [t('mixer.rests', { name: rests.name[lang] })] : []),
    ...(rests && comingSnacks(snacks, rests.id, today).length > 0 ? [t('mixer.restsDays')] : []),
  ];
}

export interface TakenOut {
  undo: () => Promise<void>;
  /** Practice days that are free again. */
  freed?: number;
}

/** How to take a pad off the mixer; it gives back how to undo that. Pads without one stay or have their own page. */
export function unplugOf(pad: Pad, profile: Profile, today: string): (() => Promise<TakenOut>) | undefined {
  switch (pad.kind) {
    case 'skill':
      return () =>
        db.transaction('rw', tables, async () => {
          const runs = await awake(profile.id);
          const ids = await restJourneys(db, profile.id);
          const freed = await freeDays(
            profile.id,
            runs.map((r) => r.journeyId),
            today,
          );
          return {
            freed: freed.length,
            undo: () =>
              db.transaction('rw', tables, async () => {
                await wakeJourneys(db, ids);
                await planSnacks(db, profile.id, freed);
              }),
          };
        });
    case 'rhythm':
      return async () => {
        await leavePath(db, pad.enrollment.id, today);
        return { undo: () => rejoinPath(db, pad.enrollment.id) };
      };
    case 'big':
      // On the day itself it could not be set again.
      return pad.goal.date > today
        ? async () => {
            await setBigGoal(db, profile.id, undefined, today);
            return { undo: () => setBigGoal(db, profile.id, pad.goal, today) };
          }
        : undefined;
    case 'collected':
      return async () => {
        await endCollectGoal(db, profile.id, pad.progress.goal.id);
        return { undo: () => saveCollectGoal(db, profile.id, pad.progress.goal, today) };
      };
    default:
      return undefined;
  }
}
