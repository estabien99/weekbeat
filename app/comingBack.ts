import {
  breakSince,
  isHardSession,
  isPaused,
  lighterWeek,
  toIsoDate,
  weekOf,
  type ActivityType,
  type Id,
  type IsoDate,
  type KnowledgeRule,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';

/**
 * Back after a trip or a quiet week (#230). A longer break has the gentle restart (`breakSince`); a week or so only
 * needs a first step. The days here are product tuning, not training rules.
 */

/** This many days without a session are a gap, for someone who usually trains more often than weekly. */
const GAP_DAYS = 7;
const OFTEN = { sessions: 4, days: 21 };
/** A trip that was entered counts from this many days away, and this long after it. */
const TRIP_DAYS = 3;
const AFTER_TRIP_DAYS = 5;

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/** Sorted days with a session: were there enough of them in the weeks before the last one? */
const isHabit = (days: readonly IsoDate[]): boolean =>
  days.filter((d) => d > addDays(days.at(-1)!, -OFTEN.days)).length >= OFTEN.sessions;

/** What the person comes back from, as a key for "I don't need this"; undefined when there is nothing to offer. */
export function comingBack(
  profile: Profile,
  logs: readonly Pick<LoggedActivity, 'profileId' | 'start' | 'micro'>[],
  today: IsoDate,
): string | undefined {
  if (isPaused(profile, today) || breakSince(profile, logs, today)) return undefined;
  const away = (profile.otherWeeks ?? []).flatMap((w) =>
    w.days.filter((d) => d.away).map((d) => addDays(w.week, d.day - 1)),
  );
  if (away.includes(today)) return undefined;
  const days = [...new Set(logs.filter((l) => l.profileId === profile.id && !l.micro).map((l) => l.start.slice(0, 10)))]
    .filter((d) => d <= today)
    .sort();
  const last = days.at(-1);
  if (!last) return undefined;

  let home = away
    .filter((d) => d < today)
    .sort()
    .at(-1);
  if (home && home >= addDays(today, -AFTER_TRIP_DAYS) && last <= home) {
    const back = home;
    let length = 0;
    for (; away.includes(home); home = addDays(home, -1)) length++;
    if (length >= TRIP_DAYS) return `trip:${back}`;
  }
  return isHabit(days) && last <= addDays(today, -GAP_DAYS) ? `gap:${last}` : undefined;
}

/** What decides whether the week has room for a hard session today. */
export interface HardInput {
  profile: Profile;
  logs: readonly Pick<LoggedActivity, 'activityTypeId' | 'start' | 'micro' | 'mergedIntoId' | 'plannedSessionId'>[];
  /** The person's sessions, also the done ones: they know which kind of ride a log was. */
  sessions: readonly Pick<PlannedSession, 'id' | 'activityTypeId' | 'start' | 'status' | 'effort'>[];
  catalogue: readonly ActivityType[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
}

/**
 * Whether a hard session fits today: not in a lighter week, not the day before or after another one, and only while the
 * week has room for one (`hard-sessions` rule).
 */
export function roomForHard({ profile, logs, sessions, catalogue, rules, today }: HardInput): boolean {
  const monday = toIsoDate(weekOf(new Date(`${today}T12:00`))[0]!);
  const most = rules.find((r) => r.part === 'hard-sessions')?.data.maxPerWeek ?? 0;
  if (lighterWeek(profile, monday)) return false;
  const effortOf = new Map(sessions.map((s) => [s.id, s.effort]));
  const hard = (id: Id, effort: PlannedSession['effort']) =>
    isHardSession({ activity: catalogue.find((a) => a.id === id), effort });
  const days = [
    ...logs
      .filter((l) => !l.micro && !l.mergedIntoId)
      .filter((l) => hard(l.activityTypeId, l.plannedSessionId ? effortOf.get(l.plannedSessionId) : undefined)),
    ...sessions
      .filter((s) => s.status === 'accepted' || s.status === 'proposed')
      .filter((s) => hard(s.activityTypeId, s.effort)),
  ].map((x) => x.start.slice(0, 10));
  if (days.some((d) => d >= addDays(today, -1) && d <= addDays(today, 1))) return false;
  return days.filter((d) => d >= monday && d < addDays(monday, 7)).length < most;
}

/**
 * Whether a short, hard workout fits today as the first one back: for someone who trained often before (the level says
 * little, everyone starts as a beginner), and only where a hard session fits at all. The gentle first step is offered
 * either way.
 */
export function hardFits(input: HardInput): boolean {
  const trained = [...new Set(input.logs.filter((l) => !l.micro).map((l) => l.start.slice(0, 10)))]
    .filter((d) => d <= input.today)
    .sort();
  return trained.length > 0 && isHabit(trained) && roomForHard(input);
}
