import type { TFunction } from 'i18next';
import {
  activeEnrollment,
  endCollectGoal,
  enrollPath,
  leavePath,
  pathById,
  plugInJourney,
  rejoinPath,
  restJourneys,
  rhythmPathOf,
  saveCollectGoal,
  setBigGoal,
  wakeJourneys,
  type I18nText,
  type JourneyRun,
  type Lang,
  type Profile,
} from '../core/index.ts';
import type { CrateRecord } from './crate.ts';
import { db } from './db.ts';
import type { Pad } from './mixer.ts';
import type { PathWorld } from './practiceData.ts';

/** Records that go onto the mixer with one tap; goals need numbers first, the rest has a page of its own. */
export type Pluggable = CrateRecord & { kind: 'journey' | 'routine' };
export const pluggable = (r: CrateRecord): r is Pluggable => r.kind === 'journey' || r.kind === 'routine';

/** Puts a record on the mixer and returns its pad. */
export async function plugIn(record: Pluggable, profileId: string, today: string): Promise<string> {
  if (record.kind === 'journey') {
    await plugInJourney(db, profileId, record.journey.id, today, rhythmPathOf(record.journey));
    return 'skill';
  }
  await enrollPath(db, profileId, record.path.id, today);
  return record.path.kind === 'micro' ? 'breaks' : 'rhythm';
}

export interface PlugContext {
  t: TFunction;
  lang: Lang;
  profile: Profile;
  world: PathWorld;
  runs: readonly JourneyRun[];
  /** What the person learns right now. */
  learning?: { id: string; name: I18nText };
}

/** What else happens when the record is plugged in, said before the tap: what comes along and what makes room. */
export function plugNotes(record: Pluggable, { t, lang, profile, world, runs, learning }: PlugContext): string[] {
  const running = (kind?: 'micro') =>
    pathById(activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind, kind)?.pathId ?? '');
  if (record.kind === 'routine') {
    const now = running(record.path.kind === 'micro' ? 'micro' : undefined);
    return now ? [t('mixer.ends', { name: now.name[lang] })] : [];
  }
  const known = runs.some((r) => r.journeyId === record.journey.id);
  const brings = !known && !running() && pathById(rhythmPathOf(record.journey));
  return [
    ...(known ? [t('mixer.resumes')] : []),
    ...(brings ? [t('journey.withRhythm', { name: brings.name[lang] })] : []),
    ...(learning && learning.id !== record.journey.id ? [t('mixer.rests', { name: learning.name[lang] })] : []),
  ];
}

/** How to take a pad off the mixer; it gives back how to undo that. Pads without one stay or have their own page. */
export function unplugOf(pad: Pad, profile: Profile, today: string): (() => Promise<() => Promise<void>>) | undefined {
  switch (pad.kind) {
    case 'skill':
      return async () => {
        const ids = await restJourneys(db, profile.id);
        return () => wakeJourneys(db, ids);
      };
    case 'rhythm':
      return async () => {
        await leavePath(db, pad.enrollment.id, today);
        return () => rejoinPath(db, pad.enrollment.id);
      };
    case 'big':
      // On the day itself it could not be set again.
      return pad.goal.date > today
        ? async () => {
            await setBigGoal(db, profile.id, undefined, today);
            return () => setBigGoal(db, profile.id, pad.goal, today);
          }
        : undefined;
    case 'collected':
      return async () => {
        await endCollectGoal(db, profile.id, pad.progress.goal.id);
        return () => saveCollectGoal(db, profile.id, pad.progress.goal, today);
      };
    default:
      return undefined;
  }
}
