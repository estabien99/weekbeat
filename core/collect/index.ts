import { pausePeriods } from '../game/state.ts';
import { MILESTONE_TUNING } from '../game/tuning.ts';
import { familyOf, ownTests } from '../micro/index.ts';
import { goalCovers, roundKm } from '../model/goals.ts';
import { distanceOf, mergedSessions } from '../model/merge.ts';
import type {
  ActivityType,
  CollectGoal,
  Exercise,
  IsoDate,
  KnowledgeRule,
  LoggedActivity,
  NumberGoal,
  PracticeBlock,
  PracticeSet,
  Profile,
  YearGoal,
} from '../model/types.ts';
import { practiceDose } from '../practice/index.ts';
import { toIsoDate } from '../week.ts';

/**
 * Goals that add up (#230): kilometres, active days or sessions in a year or from a day on, or a number of repetitions. They only count
 * what was done. The planner never reads them, and they say where the person is, never that they are behind.
 */

/** Repetitions a day adds to a number at most, as on the journeys (#177): doing a lot at once is never the short way. */
export const NUMBER_PER_DAY = MILESTONE_TUNING.reps.perDay;

export interface CollectInput {
  profile: Profile;
  /** Other people's rows are ignored. */
  logs: readonly LoggedActivity[];
  sets: readonly PracticeSet[];
  blocks: readonly PracticeBlock[];
  catalogue: readonly ActivityType[];
  exercises: readonly Exercise[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
}

export interface CollectProgress {
  goal: CollectGoal;
  /** What counts so far, never more than the goal. */
  done: number;
  reached: boolean;
  /** `ahead`: its year has not begun; `over`: its year has ended. */
  state: 'ahead' | 'running' | 'over';
  /** A number: what today adds so far, up to `NUMBER_PER_DAY`. */
  today?: number;
}

const add = (days: Map<IsoDate, number>, at: string, amount: number) => {
  const day = at.slice(0, 10);
  if (amount > 0) days.set(day, (days.get(day) ?? 0) + amount);
};

/** What each day adds to a year goal, whatever its year. Short exercises are no sessions and count here as little. */
function yearDays(goal: Pick<YearGoal, 'unit' | 'categories' | 'activityTypeIds'>, input: CollectInput) {
  const days = new Map<IsoDate, number>();
  const { profile, logs, catalogue } = input;
  for (const s of mergedSessions(logs.filter((l) => l.profileId === profile.id))) {
    const activity = catalogue.find((a) => a.id === s.primary.activityTypeId);
    if (!goalCovers(goal, activity)) continue;
    const day = s.primary.start.slice(0, 10);
    if (goal.unit === 'days') days.set(day, 1);
    else add(days, day, goal.unit === 'km' ? (distanceOf(s.logs) ?? 0) : 1);
  }
  return days;
}

/**
 * Repetitions each day adds to a number, uncapped: sets and tests of the exercise and its variants. A tap without a
 * number counts as the smaller end of the set the person's own test allowed that day; without a test it is unknown.
 */
function numberDays(exerciseId: string, { profile, sets, blocks, exercises, rules }: CollectInput) {
  const family = familyOf(exerciseId, exercises);
  const tests = ownTests(profile.id, sets, blocks);
  const days = new Map<IsoDate, number>();
  for (const s of sets) {
    if (s.profileId !== profile.id) continue;
    const block = s.blockId ? blocks.find((b) => b.id === s.blockId) : undefined;
    const id = s.exerciseId ?? block?.exerciseId;
    if (!id || familyOf(id, exercises) !== family) continue;
    if (s.reps !== undefined) {
      add(days, s.at, s.reps);
      continue;
    }
    const day = s.at.slice(0, 10);
    const test = block?.test ?? tests.find((x) => x.exerciseId === id && x.on <= day);
    const exercise = exercises.find((e) => e.id === id);
    add(days, day, (exercise && test && practiceDose(exercise, test.reps, rules)?.reps.min) ?? 0);
  }
  return days;
}

/** Whether a set of the exercise counts toward the number. */
export const countsForNumber = (goal: NumberGoal, exerciseId: string, exercises: readonly Exercise[]): boolean =>
  familyOf(goal.exerciseId, exercises) === familyOf(exerciseId, exercises);

/** How far a goal is. Paused days count nothing, as everywhere. Same inputs, same progress. */
export function collectProgress(goal: CollectGoal, input: CollectInput): CollectProgress {
  const { profile, today } = input;
  const pauses = pausePeriods(profile, today);
  const counts = (day: IsoDate) => day <= today && !pauses.some((p) => p.from <= day && day <= p.to);
  const capped = (sum: number) => ({ done: Math.min(goal.target, roundKm(sum)), reached: sum >= goal.target });
  if (goal.kind === 'year') {
    const year = String(goal.year);
    const days = [...yearDays(goal, input)].filter(([day]) => day.startsWith(year) && counts(day));
    const now = today.slice(0, 4);
    return {
      goal,
      ...capped(roundKm(days.reduce((n, [, x]) => n + x, 0))),
      state: year > now ? 'ahead' : year < now ? 'over' : 'running',
    };
  }
  if (goal.kind === 'total') {
    const days = [...yearDays(goal, input)].filter(([day]) => day >= goal.since && counts(day));
    return { goal, ...capped(roundKm(days.reduce((n, [, x]) => n + x, 0))), state: 'running' };
  }
  const days = new Map(
    [...numberDays(goal.exerciseId, input)]
      .filter(([day]) => day >= goal.since && counts(day))
      .map(([day, n]) => [day, Math.min(NUMBER_PER_DAY, n)] as const),
  );
  return {
    goal,
    ...capped([...days.values()].reduce((n, x) => n + x, 0)),
    state: 'running',
    today: days.get(today) ?? 0,
  };
}

/** Weeks a suggested amount looks back on (a product choice). */
export const SUGGEST_WEEKS = 8;
/** Amounts for a number, from the journeys' milestones on. */
const NUMBERS = [100, 500, 1000, 2000, 5000, 10_000];

const plus = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  x.setDate(x.getDate() + n);
  return toIsoDate(x);
};

/** Two figures are enough for a suggestion: 1,234 becomes 1,200. Always down, never more than the person really does. */
const tidy = (n: number): number => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.floor(n / step) * step;
};

/**
 * An amount for a new goal from what the person really did in the last weeks; nothing without any. For a year: what it
 * has so far and the same again until its end. For a number: the first one beyond what the last weeks already had.
 */
export function suggestCollect(
  goal:
    | Pick<YearGoal, 'kind' | 'year' | 'unit' | 'categories' | 'activityTypeIds'>
    | Pick<NumberGoal, 'kind' | 'exerciseId'>,
  input: CollectInput,
): number | undefined {
  const { today } = input;
  const since = plus(today, -SUGGEST_WEEKS * 7);
  const days = goal.kind === 'year' ? yearDays(goal, input) : numberDays(goal.exerciseId, input);
  const sum = (from: IsoDate, to: IsoDate) =>
    [...days].reduce((n, [day, x]) => (day >= from && day <= to ? n + x : n), 0);
  const lately = sum(plus(since, 1), today);
  if (lately <= 0) return undefined;
  if (goal.kind === 'number') return NUMBERS.find((n) => n > lately);
  const first = `${goal.year}-01-01`;
  const last = new Date(`${goal.year}-12-31T12:00`).getTime();
  const from = new Date(`${today < first ? plus(first, -1) : today}T12:00`).getTime();
  const left = Math.max(0, Math.round((last - from) / 86_400_000));
  const all = sum(first, today) + (lately * left) / (SUGGEST_WEEKS * 7);
  return all < 1 ? undefined : tidy(goal.unit === 'days' ? Math.min(all, 365) : all);
}
