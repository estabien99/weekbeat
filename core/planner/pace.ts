import { SUGGEST_WEEKS, collectProgress, type CollectInput } from '../collect/index.ts';
import { roundKm } from '../model/goals.ts';
import { mergedSessions } from '../model/merge.ts';
import type { ActivityType, CollectGoal, IsoDate, KnowledgeRule, LoggedActivity, Profile } from '../model/types.ts';
import { toIsoDate } from '../week.ts';

/**
 * What a number means for a week (#347). The amount is the person's own: 300 km a year for one, 100 for another. It is
 * set next to what they did lately, never next to a norm, and it raises nothing by itself.
 */
export interface NumberPace {
  /** What is still to come. */
  left: number;
  /** Weeks until its end, at least one; none without an end. */
  weeks?: number;
  /** What each of them would bring; none without an end. */
  perWeek?: number;
  /** What a week brought lately; 0 without any entry. */
  lately: number;
}

const DAY = 86_400_000;
/** Somebody who has just started: a single outing is no weekly habit yet (a product choice). */
const MIN_WEEKS = 2;

const noon = (d: IsoDate) => new Date(`${d}T12:00`).getTime();
const plus = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  x.setDate(x.getDate() + n);
  return toIsoDate(x);
};

/** The last day a goal counts: the end of its year, or the day the person named. */
export const endOfNumber = (goal: Pick<CollectGoal, 'kind'> & { year?: number }, until?: IsoDate) =>
  goal.kind === 'year' ? `${goal.year}-12-31` : until;

/** What a week brought lately of what the goal counts. */
export function latelyPerWeek(goal: CollectGoal, input: CollectInput): number {
  const since = plus(input.today, 1 - SUGGEST_WEEKS * 7);
  const all = Number.MAX_SAFE_INTEGER;
  const window: CollectGoal =
    goal.kind === 'number'
      ? { ...goal, since, target: all }
      : {
          id: goal.id,
          kind: 'total',
          unit: goal.unit,
          target: all,
          since,
          ...(goal.categories ? { categories: goal.categories } : {}),
          ...(goal.activityTypeIds ? { activityTypeIds: goal.activityTypeIds } : {}),
        };
  const { done } = collectProgress(window, input);
  if (done === 0) return 0;
  // Who has used the app for three weeks did not do nothing in the five before.
  const own = [...input.logs, ...input.sets]
    .filter((x) => x.profileId === input.profile.id)
    .map((x) => ('at' in x ? x.at : x.start).slice(0, 10))
    .filter((d) => d <= input.today);
  const first = own.reduce((a, b) => (b < a ? b : a), input.today);
  const weeks = (noon(input.today) - noon(first < since ? since : first) + DAY) / DAY / 7;
  return done / Math.min(SUGGEST_WEEKS, Math.max(MIN_WEEKS, weeks));
}

/** How a number stands against the weeks that are left. */
export function numberPace(goal: CollectGoal, input: CollectInput, until?: IsoDate): NumberPace {
  const { done } = collectProgress(goal, input);
  const left = Math.max(0, roundKm(goal.target - done));
  const lately = latelyPerWeek(goal, input);
  const end = endOfNumber(goal, until);
  if (!end || end < input.today) return { left, lately };
  const start = goal.kind === 'year' ? `${goal.year}-01-01` : input.today;
  const from = start > input.today ? start : input.today;
  const weeks = Math.max(1, (noon(end) - noon(from)) / DAY / 7);
  return { left, weeks, perWeek: left / weeks, lately };
}

/** An amount in steps people think in: 6.13 becomes 6, 0.42 becomes 0.4. */
export const roundPace = (n: number): number => (n >= 3 ? Math.round(n) : Math.round(n * 10) / 10);

/** Whether the amount asks for more than the last weeks brought. Unknown without any entry. */
export const asksMore = ({ perWeek, lately }: NumberPace): boolean =>
  perWeek !== undefined && lately > 0 && roundPace(perWeek) > roundPace(lately);

/** Two figures are enough for an amount somebody chooses: 437 becomes 430. */
const tidy = (n: number): number => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.floor(n / step) * step;
};

/** The amount that weeks like the last ones lead to, what is done already included. */
export function amountThatFits(goal: CollectGoal, pace: NumberPace): number | undefined {
  if (pace.weeks === undefined || pace.lately <= 0) return undefined;
  const n = tidy(Math.max(1, goal.target - pace.left + pace.lately * pace.weeks));
  return n >= 1 && n < goal.target ? n : undefined;
}

/**
 * Sessions of its sport a number asks of the week that starts on `input.today`: its kilometres at the length the person
 * usually goes. One while nobody knows that length, or while it has no end; none once it is reached or before it starts.
 */
export function sessionsForNumber(goal: CollectGoal, input: CollectInput, until?: IsoDate): number {
  if (goal.kind === 'number') return 0;
  const { reached, state } = collectProgress(goal, input);
  if (reached || state !== 'running' || (until !== undefined && until < input.today)) return 0;
  const { perWeek } = numberPace(goal, input, until);
  if (perWeek === undefined) return 1;
  if (goal.unit !== 'km') return Math.max(1, Math.round(perWeek));
  const since = plus(input.today, -SUGGEST_WEEKS * 7);
  const ids = goal.activityTypeIds;
  const count = mergedSessions(input.logs.filter((l) => l.profileId === input.profile.id)).filter(
    ({ primary: p, logs }) =>
      p.start.slice(0, 10) > since &&
      p.start.slice(0, 10) <= input.today &&
      (!ids || ids.includes(p.activityTypeId)) &&
      logs.some((l) => l.distanceKm !== undefined),
  ).length;
  if (count === 0) return 1;
  const span = { ...goal, kind: 'total' as const, target: Number.MAX_SAFE_INTEGER, since: plus(since, 1) };
  const km = collectProgress(span, input).done;
  return km > 0 ? Math.max(1, Math.round(perWeek / (km / count))) : 1;
}

/**
 * The same for the goal in front in the week that starts on `weekStart`. Only what was done before that week says how
 * much, so what it asks for stays the same while the week is played.
 */
export function forNumberIn(
  profile: Profile,
  weekStart: IsoDate,
  {
    logs,
    catalogue,
    rules,
  }: { logs: readonly LoggedActivity[]; catalogue: readonly ActivityType[]; rules: readonly KnowledgeRule[] },
): number {
  const { aim } = profile;
  const goal = aim?.kind === 'number' ? profile.collectGoals?.find((g) => g.id === aim.collectId) : undefined;
  if (!goal) return 0;
  const before = logs.filter((l) => l.start < weekStart);
  const input = { profile, logs: before, catalogue, rules, today: weekStart, sets: [], blocks: [], exercises: [] };
  return sessionsForNumber(goal, input, aim?.until);
}
