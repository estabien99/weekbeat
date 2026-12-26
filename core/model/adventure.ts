import type { WeekbeatDB } from './db.ts';
import { ValidationError } from './repo.ts';
import type { AdventureRun, Id } from './types.ts';

/** Reading a story (#218): where the person is and what they chose. What is open follows from the logs. */

async function change(
  db: WeekbeatDB,
  profileId: Id,
  next: (runs: AdventureRun[], run: AdventureRun | undefined) => AdventureRun[],
): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(profileId);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    const runs = p.adventures ?? [];
    await db.profiles.update(profileId, { adventures: next(runs, runs.at(-1)) });
  });
}

/** Changes the current run; without one there is nothing to change. */
const changeRun = (db: WeekbeatDB, profileId: Id, f: (run: AdventureRun) => AdventureRun) =>
  change(db, profileId, (runs, run) => (run ? [...runs.slice(0, -1), f(run)] : runs));

/** Starts a story, or the same one again: earlier runs stay. `now`: local date and time. */
export const startAdventure = (db: WeekbeatDB, profileId: Id, storyId: Id, now: string): Promise<void> =>
  change(db, profileId, (runs) => [...runs, { storyId, startedAt: now, at: 0, picks: [] }]);

/** "No thanks" to the offer of a story (#220): an empty list, so it is not offered again. Runs already there stay. */
export const declineStories = (db: WeekbeatDB, profileId: Id): Promise<void> => change(db, profileId, (runs) => runs);

/** Back to a story begun earlier, where it was left; without one nothing changes. */
export const resumeAdventure = (db: WeekbeatDB, profileId: Id, storyId: Id): Promise<void> =>
  change(db, profileId, (runs) => {
    const i = runs.findLastIndex((r) => r.storyId === storyId);
    if (i < 0) return runs;
    const run = { ...runs[i]! };
    delete run.resting;
    return [...runs.slice(0, i), ...runs.slice(i + 1), run];
  });

/** Goes on from scene `from`; a second tap on the same button changes nothing. */
export const nextScene = (db: WeekbeatDB, profileId: Id, from: number): Promise<void> =>
  changeRun(db, profileId, (run) => (run.at === from ? { ...run, at: from + 1 } : run));

/** Decides at scene `at`, once. */
export const pickInStory = (
  db: WeekbeatDB,
  profileId: Id,
  at: number,
  pick: Id,
  options: readonly Id[],
): Promise<void> =>
  changeRun(db, profileId, (run) =>
    run.at === at && options.includes(pick) && !run.picks.some((p) => options.includes(p))
      ? { ...run, picks: [...run.picks, pick] }
      : run,
  );

/** Puts the story aside or takes it up again; it stays where it was. */
export const restAdventure = (db: WeekbeatDB, profileId: Id, resting: boolean): Promise<void> =>
  changeRun(db, profileId, (run) => {
    const next = { ...run };
    if (resting) next.resting = true;
    else delete next.resting;
    return next;
  });
