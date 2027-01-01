import { intensityOf, intensityThresholds, matchesSuggestion } from '../knowledge.ts';
import { goalAmount, goalCovers, goalsOfWeek, isMix, roundAmount } from '../model/goals.ts';
import { hobbiesOfWeek } from '../model/hobbies.ts';
import { healthHold } from '../model/health.ts';
import { type MergedSession, distanceOf, mergedSessions } from '../model/merge.ts';
import { gameGoals } from '../model/remix.ts';
import type {
  ActivityType,
  Badge,
  GameMode,
  IsoDate,
  KnowledgeRule,
  LoggedActivity,
  PlannedSession,
  Profile,
  WeeklyGoal,
  XPEvent,
} from '../model/types.ts';
import { toIsoDate, weekOf } from '../week.ts';
import { type QuestProgress, badgesOf, questsOf } from './extras.ts';
import { levelOf, xpForLevel } from './level.ts';
import { type BonusReason, GAME_TUNING } from './tuning.ts';

export interface GameInput {
  profile: Profile;
  /** The household's game mode; 'off' switches the game off for everyone. */
  gameMode?: GameMode;
  /** All logs (any person, any week); the game picks this person's. */
  logs: readonly LoggedActivity[];
  /** Planned sessions: tell coach-plan workouts (combo) and shared sessions (together). */
  planned: readonly PlannedSession[];
  catalogue: readonly ActivityType[];
  rules: KnowledgeRule[];
  /** Today, local date: the week that contains it is still running. */
  today: IsoDate;
  /** Starts with the week of this day, when that is before the first session. */
  from?: IsoDate;
}

export interface GoalProgress {
  goal: WeeklyGoal;
  /** Sessions or minutes that count, up to the weekly maximum. */
  done: number;
  reached: boolean;
}

/**
 * met: every goal reached. paused: not met and the week has paused days (neither counts nor breaks the streak).
 * partly: an ended week with a good part of it (`GAME_TUNING.partlyFrom`, counts for the streak too). open: the running
 * week. missed: an ended week with less (the streak restarts, nothing else happens).
 */
export type WeekStatus = 'met' | 'partly' | 'paused' | 'open' | 'missed';

/** Whether an ended (or already met) week counts for the weeks in a row. */
export function keepsStreak(s: WeekStatus): boolean {
  return s === 'met' || s === 'partly';
}

export interface GameWeek {
  /** Monday, YYYY-MM-DD. */
  weekStart: IsoDate;
  status: WeekStatus;
  goals: GoalProgress[];
  /** How much of the week's goals is done, 0 to 1; with several goals their average. */
  share: number;
  /** Sessions that count toward the goal and earn XP (paused days and sessions beyond the maximum don't). */
  counted: MergedSession[];
  xp: number;
}

/** How the weeks went, without any points: for everyone, also with the game off. */
export interface WeekHistory {
  /** Oldest first, up to the week that contains `today`. */
  weeks: GameWeek[];
  /** Weeks in a row with the goal met or partly met; paused and running weeks are skipped. */
  streak: number;
  /** Longest streak so far; kept for good. */
  bestStreak: number;
}

export interface GameState extends WeekHistory {
  xp: number;
  /** Starts at 1, never goes down. */
  level: number;
  /** Total XP at which the next level starts. */
  nextLevelXp: number;
  events: XPEvent[];
  /** Firsts and milestones, oldest first; never taken away. */
  badges: Badge[];
  /** This month's quests. */
  quests: QuestProgress[];
}

const day = (iso: string): IsoDate => iso.slice(0, 10);
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);
const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/**
 * Pause periods (inclusive dates): recorded pauses, the current one up to `pausedUntil`, an open health hold or sick mode
 * from the day of the check on (nothing counts for training through red flags).
 */
export function pausePeriods(profile: Profile, today: IsoDate): { from: IsoDate; to: IsoDate }[] {
  const periods = [...(profile.pauses ?? [])];
  if (profile.pausedUntil && profile.pausedUntil >= today) periods.push({ from: today, to: profile.pausedUntil });
  if (healthHold(profile)) periods.push({ from: profile.health!.checkedOn, to: '9999-12-31' });
  if (profile.sickSince) periods.push({ from: profile.sickSince, to: '9999-12-31' });
  return periods;
}

/** Whether the game is on for this person: their own switch and the household's mode. */
export function gameEnabled(profile: Profile, gameMode?: GameMode): boolean {
  return profile.game.enabled && gameMode !== 'off';
}

/**
 * The person's game state, derived from their logs; nothing of it is stored or edited. Returns null when the
 * game is off. Same inputs, same state.
 */
export function gameState(input: GameInput): GameState | null {
  const { profile, today, rules } = input;
  if (!gameEnabled(profile, input.gameMode)) return null;
  const { weeks, streak, bestStreak, events, activities } = derive(input);
  const xp = events.reduce((n, e) => n + e.xp, 0);
  const level = levelOf(xp);
  const ctx = { profile, weeks, events, activities, rules, today };
  return {
    weeks,
    streak,
    bestStreak,
    xp,
    level,
    nextLevelXp: xpForLevel(level + 1),
    events,
    badges: badgesOf(ctx),
    quests: questsOf(ctx),
  };
}

/** The same weeks for the plain mode (#230): goals and weeks in a row, whether the game is on or off. */
export function weekHistory(input: Omit<GameInput, 'gameMode'>): WeekHistory {
  const { weeks, streak, bestStreak } = derive(input);
  return { weeks, streak, bestStreak };
}

function derive(input: GameInput) {
  const { profile, today } = input;
  const activities = new Map(input.catalogue.map((a) => [a.id, a]));
  const thresholds = intensityThresholds(input.rules);
  const plannedById = new Map(input.planned.map((s) => [s.id, s]));
  const pauses = pausePeriods(profile, today);
  const pausedDay = (d: IsoDate) => pauses.some((p) => p.from <= d && d <= p.to);

  // Complement rules for the hobbies of a week, for the complement bonus. In the week of a change either hobbies count.
  const complementsOf = (w: IsoDate) => {
    const { began, ended } = hobbiesOfWeek(profile, w);
    return input.rules.flatMap((r) =>
      r.part === 'complement' && r.data.forActivityIds.some((id) => began.includes(id) || ended.includes(id))
        ? [r.data]
        : [],
    );
  };

  const sessions = mergedSessions(
    input.logs.filter((l) => l.profileId === profile.id),
    input.planned,
  );
  // Micro sessions (#107) are not sessions: no XP, no session goal; their minutes count toward minutes goals.
  const micro = input.logs.filter((l) => l.profileId === profile.id && l.micro && !l.mergedIntoId);
  const byWeek = new Map<IsoDate, MergedSession[]>();
  for (const s of sessions) {
    const w = mondayOf(day(s.primary.start));
    byWeek.set(w, [...(byWeek.get(w) ?? []), s]);
  }

  // Weekly maximum: the person's own game maximum if set, else the week's sessions goal; minutes goals cap minutes.
  const capsOf = (sets: readonly WeeklyGoal[][]) => {
    const targets = (kind: WeeklyGoal['kind']) => sets.flat().flatMap((g) => (g.kind === kind ? [g.target] : []));
    const sessions = targets('sessions');
    const minutes = targets('minutes');
    const maxSessions = profile.game.weeklyMaxSessions ?? (sessions.length ? Math.max(...sessions) : undefined);
    return {
      maxSessions,
      maxMinutes: maxSessions === undefined && minutes.length ? Math.max(...minutes) : undefined,
    };
  };

  const minutesOf = (s: MergedSession) => Math.max(...s.logs.map((l) => l.durationMin));
  const activityOf = (s: MergedSession) => activities.get(s.primary.activityTypeId);
  const matchesGoal = (g: WeeklyGoal, s: MergedSession) => goalCovers(g, activityOf(s));
  const amountOf = (g: WeeklyGoal, s: MergedSession) =>
    goalAmount(g, { durationMin: minutesOf(s), distanceKm: distanceOf(s.logs) });
  /**
   * Several goals side by side (#210): a session counts while a goal it serves is still open, so a long ride earns no
   * more than itself. One that brings no goal further (none covers it, or a ride without known kilometres) may stand
   * in for a goal, as often as there are open goals.
   */
  const standsIn = (goals: readonly WeeklyGoal[], s: MergedSession) =>
    !goals.some((g) => matchesGoal(g, s) && amountOf(g, s) > 0);
  const countsInMix = (goals: readonly WeeklyGoal[], before: readonly MergedSession[], s: MergedSession): boolean => {
    const open = goals.filter(
      (g) => before.filter((b) => matchesGoal(g, b)).reduce((n, b) => n + amountOf(g, b), 0) < g.target,
    );
    if (goals.some((g) => matchesGoal(g, s)) && !open.some((g) => matchesGoal(g, s))) return false;
    return !standsIn(goals, s) || before.filter((b) => standsIn(goals, b)).length < open.length;
  };

  const thisWeek = mondayOf(today);
  const firstWeek = [
    ...byWeek.keys(),
    ...pauses.map((p) => mondayOf(p.from)),
    ...(profile.restDays ?? []).map(mondayOf),
    ...(input.from ? [mondayOf(input.from)] : []),
    thisWeek,
  ].sort()[0]!;

  const weeks: GameWeek[] = [];
  const events: XPEvent[] = [];
  for (let w = firstWeek; w <= thisWeek; w = addDays(w, 7)) {
    const goalSets = goalsOfWeek(profile, w);
    const mix = goalSets.some(isMix);
    const caps = capsOf(goalSets);
    const maxSessions = mix ? profile.game.weeklyMaxSessions : caps.maxSessions;
    const maxMinutes = mix ? undefined : caps.maxMinutes;
    const counted: MergedSession[] = [];
    let minutes = 0;
    for (const s of byWeek.get(w) ?? []) {
      if (pausedDay(day(s.primary.start))) continue;
      if (maxSessions !== undefined && counted.length >= maxSessions) break;
      if (maxMinutes !== undefined && minutes >= maxMinutes) break;
      if (mix && !goalSets.some((goals) => countsInMix(goals, counted, s))) continue;
      counted.push(s);
      minutes += minutesOf(s);
    }

    const complements = complementsOf(w);
    let weekXp = 0;
    counted.forEach((s, i) => {
      const activity = activityOf(s);
      const intensity = activity ? intensityOf(activity.met, thresholds) : 'light';
      const at = s.primary.start;
      const add = (reason: 'base' | BonusReason, xp: number) => {
        events.push({
          id: `${s.primary.id}:${reason}`,
          profileId: profile.id,
          loggedActivityId: s.primary.id,
          at,
          xp,
          reason,
        });
        weekXp += xp;
      };
      add('base', Math.round(minutesOf(s) * GAME_TUNING.xpPerMinute[intensity]));
      if (s.combo) add('combo', GAME_TUNING.bonus.combo);
      const together = s.logs.some((l) => {
        const p = l.plannedSessionId ? plannedById.get(l.plannedSessionId) : undefined;
        return (p?.withProfileIds?.length ?? 0) > 0;
      });
      if (together) add('together', GAME_TUNING.bonus.together);
      const earlier = counted.slice(0, i).map((x) => activityOf(x)?.category);
      if (activity && i > 0 && !earlier.includes(activity.category)) add('variety', GAME_TUNING.bonus.variety);
      if (
        activity &&
        complements.some((c) => !c.forActivityIds.includes(activity.id) && matchesSuggestion(activity, c.suggest))
      )
        add('complement', GAME_TUNING.bonus.complement);
    });

    // Planned rest: one recovery bonus per week for a rest day that has passed with no training and no pause.
    // It never counts toward the goal or the streak.
    const trained = new Set((byWeek.get(w) ?? []).map((s) => day(s.primary.start)));
    const rested = (profile.restDays ?? []).find(
      (d) => mondayOf(d) === w && d < today && !trained.has(d) && !pausedDay(d),
    );
    if (rested) {
      events.push({
        id: `rest:${rested}`,
        profileId: profile.id,
        at: `${rested}T00:00`,
        xp: GAME_TUNING.restDayXp,
        reason: 'recovery',
      });
      weekXp += GAME_TUNING.restDayXp;
    }

    const progressOf = (goal: WeeklyGoal): GoalProgress => {
      const matching = counted.filter((s) => matchesGoal(goal, s));
      const microMinutes = micro
        .filter((l) => {
          const d = day(l.start);
          return mondayOf(d) === w && !pausedDay(d) && goalCovers(goal, activities.get(l.activityTypeId));
        })
        .reduce((n, l) => n + l.durationMin, 0);
      const done = roundAmount(
        matching.reduce((n, s) => n + amountOf(goal, s), 0) + (goal.kind === 'minutes' ? microMinutes : 0),
      );
      return { goal, done, reached: done >= goal.target };
    };
    // In the week of a goal change either goal may be the one that is reached.
    const sets = gameGoals(profile, w).map((set) => set.map(progressOf));
    const goals = sets.find((set) => set.length > 0 && set.every((g) => g.reached)) ?? sets[0]!;
    const hasPause = Array.from({ length: 7 }, (_, i) => addDays(w, i)).some(pausedDay);
    const share =
      goals.length > 0 ? goals.reduce((n, g) => n + Math.min(1, g.done / g.goal.target), 0) / goals.length : 0;
    const status: WeekStatus =
      goals.length > 0 && goals.every((g) => g.reached)
        ? 'met'
        : hasPause
          ? 'paused'
          : w === thisWeek
            ? 'open'
            : share >= GAME_TUNING.partlyFrom
              ? 'partly'
              : 'missed';
    weeks.push({ weekStart: w, status, goals, share, counted, xp: weekXp });
  }

  let streak = 0;
  let bestStreak = 0;
  for (const week of weeks) {
    if (keepsStreak(week.status)) bestStreak = Math.max(bestStreak, ++streak);
    else if (week.status === 'missed') streak = 0;
  }

  return { weeks, streak, bestStreak, events, activities };
}
