import { toIsoDate, weekOf } from '../week.ts';
import type { WeekbeatDB } from './db.ts';
import { goalsOfWeek } from './goals.ts';
import { otherWeekOf } from './otherWeek.ts';
import { ValidationError } from './repo.ts';
import type { Id, IsoDate, Profile, Remix, RemixDirection, WeeklyGoal } from './types.ts';

/**
 * Remix (#138): every few weeks the person may choose where the next weeks go. It starts the Monday after the answer.
 * Weekbeat never turns anything up by itself: one session more happens only because the person chose it. Product
 * tuning, no training rule.
 */

/** How long a direction runs, and how long until the next question. */
export const REMIX_WEEKS = 4;
/** A quieter week is one week. */
const QUIET_WEEKS = 1;

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
const mondayAfter = (d: IsoDate): IsoDate => addDays(toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!), 7);

/** First day and last Sunday of a direction. */
export function remixSpan(r: Remix): { from: IsoDate; to: IsoDate } {
  const from = mondayAfter(r.on);
  return { from, to: addDays(from, (r.direction === 'quieter' ? QUIET_WEEKS : REMIX_WEEKS) * 7 - 1) };
}

/** The direction for the week that starts on `weekStart`; the newest wins. */
export function remixOf(profile: Pick<Profile, 'remixes'>, weekStart: IsoDate): Remix | undefined {
  return (profile.remixes ?? []).findLast((r) => {
    const { from, to } = remixSpan(r);
    return r.direction !== 'later' && from <= weekStart && weekStart <= to;
  });
}

/** Half the goal, for a quieter week. */
export const quieterTarget = (target: number) => Math.ceil(target / 2);

const quieter = (goals: readonly WeeklyGoal[]): WeeklyGoal[] =>
  goals.map((g) => ({ ...g, target: quieterTarget(g.target) }));

/** Half of everything this week: a direction (#138), or the person said this week is different (#230). Never both. */
export const isQuietWeek = (profile: Pick<Profile, 'remixes' | 'otherWeeks'>, weekStart: IsoDate): boolean =>
  remixOf(profile, weekStart)?.direction === 'quieter' || !!otherWeekOf(profile, weekStart)?.lighter;

/**
 * What the game may ask of a week, the newest goals first (two sets in the week of a change): less in a quieter one,
 * never more in a louder one.
 */
export function gameGoals(
  profile: Pick<Profile, 'goals' | 'goalHistory' | 'remixes' | 'otherWeeks'>,
  weekStart: IsoDate,
): WeeklyGoal[][] {
  const sets = goalsOfWeek(profile, weekStart);
  return isQuietWeek(profile, weekStart) ? sets.map(quieter) : sets;
}

/** The profile as the planner sees it in that week. */
export function remixed(own: Profile, weekStart: IsoDate): Profile {
  const r = remixOf(own, weekStart);
  const quiet = isQuietWeek(own, weekStart);
  const profile = quiet ? { ...own, goals: quieter(own.goals) } : own;
  if (r?.direction === 'louder' && !quiet) {
    // One session more in the week, also with several goals.
    const more = profile.goals.find((g) => g.kind === 'sessions');
    return { ...profile, goals: profile.goals.map((g) => (g === more ? { ...g, target: g.target + 1 } : g)) };
  }
  const id = r?.direction === 'new' ? r.activityTypeId : undefined;
  if (!id || profile.activityMix?.some((m) => m.activityTypeId === id && m.amount === 'off')) return profile;
  // Its turn comes first; the goal stays, so it takes the place of something else.
  return {
    ...profile,
    hobbies: [...new Set([...profile.hobbies, id])],
    activityMix: [
      ...(profile.activityMix ?? []).filter((m) => m.activityTypeId !== id),
      { activityTypeId: id, amount: 'more' },
    ],
  };
}

/** Directions that make sense for the person's goal: nothing below one session, nothing above their own maximum. */
export function remixDirections(profile: Profile): RemixDirection[] {
  const { goals, game } = profile;
  const sessions = goals.find((g) => g.kind === 'sessions');
  const max = Math.min(7, game.weeklyMaxSessions ?? 7);
  return [
    'keep',
    'new',
    ...(goals.some((g) => quieterTarget(g.target) < g.target) ? (['quieter'] as const) : []),
    ...(sessions && sessions.target < max ? (['louder'] as const) : []),
  ];
}

/** Whether the question may come up again. */
export function remixDue(profile: Profile, today: IsoDate): boolean {
  const last = profile.remixes?.at(-1);
  return !last || addDays(last.on, REMIX_WEEKS * 7) <= today;
}

/** The direction chosen last, while it is still to come or running; it can be undone. */
export function currentRemix(profile: Profile, today: IsoDate): Remix | undefined {
  const last = profile.remixes?.at(-1);
  return last && last.direction !== 'later' && remixSpan(last).to >= today ? last : undefined;
}

export async function chooseRemix(db: WeekbeatDB, profileId: Id, remix: Remix): Promise<void> {
  if (remix.direction === 'new' && !remix.activityTypeId) throw new ValidationError('activity', 'Missing activity');
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(profileId);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    await db.profiles.update(profileId, { remixes: [...(p.remixes ?? []), remix] });
  });
}

/** Takes the last answer back: the weeks go on as before. */
export async function undoRemix(db: WeekbeatDB, profileId: Id): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(profileId);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    const rest = (p.remixes ?? []).slice(0, -1);
    await db.profiles.update(profileId, { remixes: rest.length > 0 ? rest : undefined });
  });
}
