import {
  MICRO_ROUTINES,
  inPool,
  isPaused,
  suggestSnacks,
  type Exercise,
  type Id,
  type IsoDate,
  type Journey,
  type JourneyRun,
  type MicroRoutine,
  type Path,
  type PlannedSnack,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { knowledgeRules } from '../knowledge/index.ts';
import { journeyFocusFrom, type JourneyData } from './journeyData.ts';

export type PlannedBreak = PlannedSnack & { routineId: Id };

/** Where a skill goes in the week (#288): its open step, the next seven days, and the planner's own suggestion. */
export interface WhenDays {
  exercise: Exercise;
  days: IsoDate[];
  /** Days that have it already; they stay. */
  has: IsoDate[];
  suggested: IsoDate[];
}

const plusDays = (iso: IsoDate, n: number): IsoDate =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const nextDays = (today: IsoDate): IsoDate[] => Array.from({ length: 7 }, (_, i) => plusDays(today, i));

/** Every other day first, then the ones between: breaks spread out as long as there is room. */
export const SPREAD = [0, 2, 4, 6, 1, 3, 5];

/** Where short breaks go in the week (#288): which ones the routine is about, and as many days as its step asks for. */
export interface WhenBreaks {
  breaks: MicroRoutine[];
  days: IsoDate[];
  /** Days that have a break already. */
  has: IsoDate[];
  suggested: IsoDate[];
}

/** `step`: where the person is on the routine, its start without one. Nothing for routines that are not short breaks. */
export function whenBreaks(
  path: Path,
  profile: Profile,
  today: IsoDate,
  snacks: readonly PlannedSnack[],
  step = 0,
): WhenBreaks | undefined {
  const goal = (path.steps[step] ?? path.steps.at(-1))?.goal;
  if (goal?.kind !== 'micro') return undefined;
  const days = nextDays(today);
  const has = days.filter((d) => snacks.some((s) => s.routineId !== undefined && s.on === d));
  const free = SPREAD.map((i) => days[i]!).filter(
    (d) => !has.includes(d) && !profile.restDays?.includes(d) && !isPaused(profile, d),
  );
  return {
    breaks: MICRO_ROUTINES.filter((r) => !goal.activityIds || goal.activityIds.includes(r.activityTypeId)),
    days,
    has,
    suggested: free.slice(0, Math.max(0, goal.days - has.length)).sort(),
  };
}

/** The coming days with a short break. */
export const comingBreaks = (snacks: readonly PlannedSnack[], today: IsoDate): PlannedBreak[] =>
  snacks.filter((s): s is PlannedBreak => s.routineId !== undefined && s.on >= today);

/** Nothing for skills learnt in the pool, at a fork or when all is done: there is no set to put on a day. */
export function whenDays(
  journey: Journey,
  profile: Profile,
  today: IsoDate,
  data: JourneyData & { snacks: readonly PlannedSnack[] },
): WhenDays | undefined {
  const known = data.runs.find((r) => r.journeyId === journey.id);
  const run: JourneyRun = known
    ? { ...known }
    : { id: 'new', profileId: profile.id, journeyId: journey.id, startedOn: today };
  // A resting skill goes on where it was.
  delete run.resting;
  const focus = journeyFocusFrom({ ...data, runs: [run] }, profile.id, today);
  const exercise = focus && exerciseLibrary.find((e) => e.id === focus.exerciseId);
  if (!focus || !exercise || inPool(exercise)) return undefined;
  const days = nextDays(today);
  const input = { journeyFocus: [focus], exercises: exerciseLibrary, rules: knowledgeRules, weekStart: today };
  return {
    exercise,
    days,
    has: days.filter((d) => focus.snacksOn.includes(d)),
    suggested: suggestSnacks(profile, input, data.sessions).map((s) => s.on),
  };
}

/** The days a skill keeps free: its planned practice from today on. */
export const comingSnacks = (snacks: readonly PlannedSnack[], journeyId: Id, today: IsoDate) =>
  snacks.filter((s) => s.journeyId === journeyId && s.on >= today);
