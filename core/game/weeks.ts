import { trainingFor } from '../model/bigGoal.ts';
import { ownTests } from '../micro/index.ts';
import { distanceOf, mergedSessions, type MergedSession } from '../model/merge.ts';
import type { Id, IsoDate, LoggedActivity, PlannedSession, PracticeBlock, PracticeSet } from '../model/types.ts';
import { toIsoDate, weekOf } from '../week.ts';
import { pausePeriods, weekHistory, type GameInput, type GameWeek } from './state.ts';

/**
 * How somebody develops over the weeks (#230): facts from what is logged, for the page "Deine Wochen". Nothing here is
 * stored, compared with other people or read by the planner, and nothing says that a week was less than another.
 */

/** Weeks the page looks back on, the running one included (a product choice). */
export const WEEKS_SHOWN = 12;

export const WEEK_UNITS = ['sessions', 'minutes', 'km'] as const;
export type WeekUnit = (typeof WEEK_UNITS)[number];

export interface WeekSession {
  session: MergedSession;
  /** The planned session it was, if any. */
  planned?: PlannedSession;
  minutes: number;
  km?: number;
}

export interface WeekLook extends Pick<GameWeek, 'weekStart' | 'status' | 'goals' | 'share'> {
  running: boolean;
  /** Everything done that week, oldest first, also beyond the goal. Paused days count nothing, as everywhere. */
  done: WeekSession[];
  /** Minutes of short exercises; they are no sessions, but part of the week's minutes. */
  microMinutes: number;
  amounts: Record<WeekUnit, number>;
}

const dayOf = (iso: string): IsoDate => iso.slice(0, 10);
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);
const round = (n: number): number => Math.round(n * 10) / 10;

/** The last weeks, newest first; none from before the person began. Same inputs, same weeks. */
export function lastWeeks(input: Omit<GameInput, 'gameMode'>): WeekLook[] {
  const { profile, planned, today } = input;
  const pauses = pausePeriods(profile, today);
  const own = input.logs.filter((l) => {
    const d = dayOf(l.start);
    return l.profileId === profile.id && d <= today && !pauses.some((p) => p.from <= d && d <= p.to);
  });
  const plannedById = new Map(planned.map((s) => [s.id, s]));
  const sessions = mergedSessions(own, planned);
  const micro = own.filter((l) => l.micro && !l.mergedIntoId);
  const thisWeek = mondayOf(today);
  return weekHistory(input)
    .weeks.slice(-WEEKS_SHOWN)
    .reverse()
    .map(({ weekStart, status, goals, share }) => {
      const inWeek = (l: Pick<LoggedActivity, 'start'>) => mondayOf(dayOf(l.start)) === weekStart;
      const done = sessions
        .filter((s) => inWeek(s.primary))
        .map((session): WeekSession => {
          const plannedId = session.logs.find((l) => l.plannedSessionId)?.plannedSessionId;
          return {
            session,
            planned: plannedId ? plannedById.get(plannedId) : undefined,
            minutes: Math.max(...session.logs.map((l) => l.durationMin)),
            km: distanceOf(session.logs),
          };
        });
      const microMinutes = micro.filter(inWeek).reduce((n, l) => n + l.durationMin, 0);
      return {
        weekStart,
        status,
        goals,
        share,
        running: weekStart === thisWeek,
        done,
        microMinutes,
        amounts: {
          sessions: done.length,
          minutes: Math.round(done.reduce((n, s) => n + s.minutes, microMinutes)),
          km: round(done.reduce((n, s) => n + (s.km ?? 0), 0)),
        },
      };
    });
}

export interface TestResult {
  on: IsoDate;
  value: number;
}

export interface ThenAndNow {
  exerciseId: Id;
  /** Seconds for an exercise that is held, else repetitions. */
  unit: 'reps' | 'seconds';
  /** The first test; left out when the latest one is lower, so the page never holds it against anyone. */
  first?: TestResult;
  latest: TestResult;
}

/** First and latest own test of every exercise that was tested on two days or more; the latest tested comes first. */
export function thenAndNow(
  profileId: Id,
  sets: readonly PracticeSet[],
  blocks: readonly PracticeBlock[],
  today: IsoDate,
): ThenAndNow[] {
  const holds = sets.flatMap((s) =>
    s.profileId === profileId && s.test && s.exerciseId && s.seconds !== undefined
      ? [{ exerciseId: s.exerciseId, unit: 'seconds' as const, on: dayOf(s.at), at: s.at, value: s.seconds }]
      : [],
  );
  // `ownTests` keeps the day only; two tests on one day stay in the order they come in.
  const reps = ownTests(profileId, sets, blocks).map((t) => ({
    exerciseId: t.exerciseId,
    unit: 'reps' as const,
    on: t.on,
    at: t.on,
    value: t.reps,
  }));
  const byExercise = new Map<string, (typeof holds)[number][] | (typeof reps)[number][]>();
  for (const t of [...holds, ...reps]) {
    if (t.on > today) continue;
    const key = `${t.exerciseId}:${t.unit}`;
    byExercise.set(key, [...(byExercise.get(key) ?? []), t] as typeof reps);
  }
  return [...byExercise.values()]
    .flatMap((tests): ThenAndNow[] => {
      const sorted = [...tests].sort((a, b) => a.at.localeCompare(b.at));
      const [first, latest] = [sorted[0]!, sorted.at(-1)!];
      if (first.on === latest.on) return [];
      return [
        {
          exerciseId: latest.exerciseId,
          unit: latest.unit,
          ...(latest.value >= first.value ? { first: { on: first.on, value: first.value } } : {}),
          latest: { on: latest.on, value: latest.value },
        },
      ];
    })
    .sort((a, b) => b.latest.on.localeCompare(a.latest.on) || a.exerciseId.localeCompare(b.exerciseId));
}

export interface FirstTime {
  activityTypeId: Id;
  on: IsoDate;
}

/**
 * Sports that joined since `from`, newest first. What was there in the person's first week is where they started, not
 * something new; a longer or easier form of a sport is the same sport.
 */
export function firstTimes(profileId: Id, logs: readonly LoggedActivity[], from: IsoDate, today: IsoDate): FirstTime[] {
  const first = new Map<Id, IsoDate>();
  for (const { primary } of mergedSessions(logs.filter((l) => l.profileId === profileId))) {
    const id = trainingFor({ activityTypeId: primary.activityTypeId });
    if (!first.has(id)) first.set(id, dayOf(primary.start));
  }
  const days = [...first.values()].sort();
  if (days.length === 0) return [];
  const began = mondayOf(days[0]!);
  return [...first]
    .filter(([, on]) => on >= from && on <= today && mondayOf(on) !== began)
    .map(([activityTypeId, on]) => ({ activityTypeId, on }))
    .sort((a, b) => b.on.localeCompare(a.on) || a.activityTypeId.localeCompare(b.activityTypeId));
}
