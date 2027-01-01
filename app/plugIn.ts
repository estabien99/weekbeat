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
  removeSession,
  removeSnack,
  reopenCollectGoal,
  restJourneys,
  rhythmPathOf,
  setBigGoal,
  wakeJourneys,
  type I18nText,
  type Id,
  type IsoDate,
  type JourneyRun,
  type Lang,
  type PathKind,
  type PlannedSnack,
  type Profile,
  type SnackPart,
} from '../core/index.ts';
import type { CrateRecord } from './crate.ts';
import { db } from './db.ts';
import type { Pad } from './mixer.ts';
import { planDays } from './planTurn.ts';
import type { PathWorld } from './practiceData.ts';
import { putSessions, type SportDay } from './sportDays.ts';
import { comingBreaks, comingSnacks } from './whenDays.ts';

/** Records that go onto the mixer with one tap; goals need numbers first, the rest has a page of its own. */
export type Pluggable = CrateRecord & { kind: 'journey' | 'routine' };
export const pluggable = (r: CrateRecord): r is Pluggable => r.kind === 'journey' || r.kind === 'routine';

/** The answer to "When?": days for the skill's open step, or for short breaks. */
export type Practice = { on: IsoDate[]; part?: SnackPart } & (
  { exerciseId: Id; routineId?: undefined } | { routineId: Id; exerciseId?: undefined }
);

/** What a long routine brings into the week (#345). */
export interface Sessions {
  activityTypeId: Id;
  days: readonly SportDay[];
}

const snacksOf = (profileId: Id) => db.plannedSnacks.where('profileId').equals(profileId).toArray();

/** Takes coming practice or breaks off the week and returns them. */
async function freeDays(
  profileId: Id,
  which: (all: readonly PlannedSnack[]) => PlannedSnack[],
): Promise<PlannedSnack[]> {
  const gone = which(await snacksOf(profileId));
  for (const s of gone) await removeSnack(db, s.id);
  return gone;
}

/** Puts practice or breaks on their days and returns what is new there. */
export async function putOnDays(profileId: Id, when: Practice, journeyId?: Id): Promise<Id[]> {
  const before = new Set((await snacksOf(profileId)).map((s) => s.id));
  const { on: days, part } = when;
  await planSnacks(
    db,
    profileId,
    days.map((on) => ({
      on,
      ...(part ? { part } : {}),
      ...(when.routineId !== undefined
        ? { routineId: when.routineId }
        : { exerciseId: when.exerciseId, ...(journeyId ? { journeyId } : {}) }),
    })),
  );
  return (await snacksOf(profileId)).map((s) => s.id).filter((id) => !before.has(id));
}
const tables = [
  db.profiles,
  db.journeyRuns,
  db.pathEnrollments,
  db.plannedSnacks,
  db.plannedSessions,
  db.loggedActivities,
];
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
  /** The sessions of a long routine (#345). */
  sessions?: Sessions,
): Promise<{ pad: string; undo: () => Promise<void> }> {
  return db.transaction('rw', tables, async () => {
    const paths = await walking(profileId);
    const runs = await awake(profileId);
    let freed: PlannedSnack[] = [];
    let added: Id[] = [];
    let planned: Id[] = [];
    let pad: string;
    if (record.kind === 'journey') {
      const journeyId = record.journey.id;
      const hobbies = (await db.profiles.get(profileId))?.hobbies ?? [];
      await plugInJourney(db, profileId, journeyId, today, rhythmPathOf(record.journey, hobbies));
      const others = runs.map((r) => r.journeyId).filter((id) => id !== journeyId);
      freed = await freeDays(profileId, (all) => others.flatMap((id) => comingSnacks(all, id, today)));
      if (when) added = await putOnDays(profileId, when, journeyId);
      pad = 'skill';
    } else {
      await enrollPath(db, profileId, record.path.id, today);
      const breaks = record.path.kind === 'micro';
      if (breaks) freed = await freeDays(profileId, (all) => comingBreaks(all, today));
      if (when) added = await putOnDays(profileId, when);
      if (sessions) planned = await putSessions(profileId, sessions.activityTypeId, sessions.days);
      pad = breaks ? 'breaks' : record.path.kind === 'plan' ? 'plan' : 'rhythm';
    }
    const undo = () =>
      db.transaction('rw', tables, async () => {
        for (const id of added) await removeSnack(db, id);
        for (const id of planned) await removeSession(db, id);
        if (record.kind === 'journey') {
          await restJourneys(db, profileId);
          await wakeJourneys(
            db,
            runs.map((r) => r.id),
          );
        }
        await planSnacks(db, profileId, freed);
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
  const running = (kind?: PathKind) =>
    pathById(activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind, kind)?.pathId ?? '');
  if (record.kind === 'routine') {
    const now = running(record.path.kind);
    // A plan needs the days it asks for; the weekly goal stays what it is.
    const goal = profile.goals.find((g) => g.kind === 'sessions');
    const needs = record.path.kind === 'plan' ? planDays(record.path) : 0;
    const tight = goal && goal.target < needs ? [t('plans.tight', { count: needs, goal: goal.target })] : [];
    const frees = record.path.kind === 'micro' && comingBreaks(snacks, today).length > 0;
    return [
      ...(now ? [t(now.kind === 'plan' ? 'plans.ends' : 'mixer.ends', { name: now.name[lang] })] : []),
      ...(frees ? [t('mixer.restsDays')] : []),
      ...tight,
    ];
  }
  const known = runs.some((r) => r.journeyId === record.journey.id);
  const brings = !known && !running() && pathById(rhythmPathOf(record.journey, profile.hobbies) ?? '');
  const rests = learning && learning.id !== record.journey.id ? learning : undefined;
  return [
    ...(known ? [t('mixer.resumes')] : []),
    ...(brings ? [t('journey.withRhythm', { name: brings.name[lang] })] : []),
    ...(rests
      ? [t(rests.id === profile.aim?.journeyId ? 'mixer.restsGoal' : 'mixer.rests', { name: rests.name[lang] })]
      : []),
    ...(rests && comingSnacks(snacks, rests.id, today).length > 0 ? [t('mixer.restsDays')] : []),
  ];
}

export interface TakenOut {
  undo: () => Promise<void>;
  /** Practice days that are free again. */
  freed?: number;
  /** It was a goal of the person's, in front or waiting, and that is over now. */
  endedAim?: boolean;
}

/** How to take a pad off the mixer; it gives back how to undo that. Pads without one stay or have their own page. */
export function unplugOf(pad: Pad, profile: Profile, today: string): (() => Promise<TakenOut>) | undefined {
  switch (pad.kind) {
    case 'skill':
      return () =>
        db.transaction('rw', tables, async () => {
          const runs = await awake(profile.id);
          const ids = await restJourneys(db, profile.id);
          const freed = await freeDays(profile.id, (all) => runs.flatMap((r) => comingSnacks(all, r.journeyId, today)));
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
      return () =>
        db.transaction('rw', tables, async () => {
          await leavePath(db, pad.enrollment.id, today);
          const breaks = pathById(pad.enrollment.pathId)?.kind === 'micro';
          const freed = breaks ? await freeDays(profile.id, (all) => comingBreaks(all, today)) : [];
          return {
            freed: freed.length,
            undo: () =>
              db.transaction('rw', tables, async () => {
                await rejoinPath(db, pad.enrollment.id);
                await planSnacks(db, profile.id, freed);
              }),
          };
        });
    case 'big':
      // On the day itself it could not be set again.
      return pad.goal.date > today
        ? async () => {
            // The day in front stays, and so does what it is called.
            const name = (profile.aim?.kind === 'day' ? profile.aim.name : undefined) ?? pad.goal.name;
            await setBigGoal(db, profile.id, undefined, today);
            return { undo: () => setBigGoal(db, profile.id, { ...pad.goal, name }, today) };
          }
        : undefined;
    case 'collected':
      return async () => {
        const { goal } = pad.progress;
        const ended = await endCollectGoal(db, profile.id, goal.id, today);
        return {
          endedAim: ended.front !== undefined || ended.waiting.length > 0,
          undo: () => reopenCollectGoal(db, profile.id, goal, ended, today),
        };
      };
    default:
      return undefined;
  }
}
