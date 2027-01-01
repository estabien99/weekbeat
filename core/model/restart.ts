import { toIsoDate, weekOf } from '../week.ts';
import type { WeekbeatDB } from './db.ts';
import { goalsOfWeek } from './goals.ts';
import { isPaused } from './health.ts';
import { gameGoals, lessOf } from './remix.ts';
import { ValidationError } from './repo.ts';
import type { Id, IsoDate, LoggedActivity, OtherWeek, Profile } from './types.ts';

/**
 * A gentle restart after a break (#230): half the goal, then three quarters, then as usual. An offer only, and the
 * person's goal stays as it is. Starting small is the rule `who-start-small`; the days and steps are product tuning.
 */

/** Days without a session that count as a break. */
export const BREAK_DAYS = 14;
/** Training days before the break; with fewer there is no habit to come back to. */
const HABIT_DAYS = 3;
/** After the first session back, the offer stays this many days. */
const BACK_DAYS = 7;
/** A first week with fewer days than this is only the run-up; the whole week after it is the half one too. */
const ENOUGH_DAYS = 5;

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);

export type LighterWeek = Required<Pick<OtherWeek, 'week' | 'lighter'>>;

/** The weeks of a restart that begins today. */
export function restartWeeks(today: IsoDate): LighterWeek[] {
  const monday = mondayOf(today);
  const half = addDays(today, ENOUGH_DAYS - 1) < addDays(monday, 7) ? [0] : [0, 1];
  return [
    ...half.map((n) => ({ week: addDays(monday, n * 7), lighter: true as const })),
    { week: addDays(monday, half.length * 7), lighter: 'some' as const },
  ];
}

/**
 * The day of the last session before a break the person is coming back from, if a restart makes sense now. Short breaks
 * (`micro`) are no sessions.
 */
export function breakSince(
  profile: Profile,
  logs: readonly Pick<LoggedActivity, 'profileId' | 'start' | 'micro'>[],
  today: IsoDate,
): IsoDate | undefined {
  if (isPaused(profile, today)) return undefined;
  const days = [...new Set(logs.filter((l) => l.profileId === profile.id && !l.micro).map((l) => l.start.slice(0, 10)))]
    .filter((d) => d <= today)
    .sort();
  const back = days.findIndex(
    (d, i) => d > addDays(today, -BACK_DAYS) && i > 0 && addDays(days[i - 1]!, BREAK_DAYS) <= d,
  );
  const before = back > 0 ? days.slice(0, back) : days;
  const last = before.at(-1);
  if (!last || before.length < HABIT_DAYS || addDays(last, BREAK_DAYS) > today) return undefined;
  // Smaller weeks chosen since then are the restart already.
  if (profile.otherWeeks?.some((w) => w.lighter && w.week > last)) return undefined;
  const monday = mondayOf(today);
  const [goals] = gameGoals(profile, monday);
  return goals?.some((g) => lessOf(g, true).target < g.target) ? last : undefined;
}

/** The person's different weeks with these made smaller, where that is less at all. */
export function withSmaller(p: Profile, smaller: readonly LighterWeek[]): OtherWeek[] {
  const others = p.otherWeeks ?? [];
  const weeks = smaller
    .filter((w) => goalsOfWeek(p, w.week)[0]!.some((g) => lessOf(g, w.lighter).target < g.target))
    .map((w): OtherWeek => {
      const own = others.find((o) => o.week === w.week);
      return { days: [], ...own, week: w.week, lighter: own?.lighter ?? w.lighter };
    });
  const rest = others.filter((o) => !weeks.some((w) => w.week === o.week));
  return [...rest, ...weeks].sort((a, b) => a.week.localeCompare(b.week));
}

/**
 * Makes the coming weeks smaller, where that is less at all (three quarters of three is three). Times and days away
 * that were said about them stay.
 */
export async function startRestart(db: WeekbeatDB, id: Id, today: IsoDate): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(id);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    await db.profiles.update(id, { otherWeeks: withSmaller(p, restartWeeks(today)) });
  });
}
