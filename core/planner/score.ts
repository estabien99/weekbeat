import { openComplements, type OpenComplement } from '../knowledge.ts';
import { goalAmount, goalCovers, isMix, isNamed, roundAmount, sessionsAsked } from '../model/goals.ts';
import { TOGETHER_PATTERN, dayPartOf, followedPatterns, slotPatternId } from '../model/patterns.ts';
import type { ActivityType, Id, KnowledgeRule, MixAmount, Weekday, WeeklyGoal } from '../model/types.ts';
import { aimParts, leadingSport, openParts, partStates, servesPart, type AimPartState } from './aimParts.ts';
import { addsFocusDay, focusDays } from './path.ts';
import { DAY_MIN, WEEK_MIN, dayIndexOf } from './time.ts';
import { type Candidate, type PathFocus, type ScoreTerm, type ScoringWeights, TERMS, type Term } from './types.ts';
import { travelTo } from './workBreak.ts';
import type { Done, ProfileWeek } from './week.ts';

/** Step 3, scoring: each term is a small function returning 0…1; the weighted sum ranks candidates. */

export const counts: (goal: WeeklyGoal, activity: ActivityType | undefined) => boolean = goalCovers;

export function progress(goal: WeeklyGoal, done: readonly Done[]): number {
  return roundAmount(done.filter((d) => counts(goal, d.activity)).reduce((sum, d) => sum + goalAmount(goal, d), 0));
}

export function unmetGoals(week: ProfileWeek): WeeklyGoal[] {
  return week.profile.goals.filter((g) => progress(g, week.done) < g.target);
}

export interface ScoreContext {
  week: ProfileWeek;
  /** Names of household members, for "together with …". */
  names?: ReadonlyMap<string, string>;
  rules: readonly KnowledgeRule[];
  catalogue: readonly ActivityType[];
  /** The current step of the person's active path (path.ts); it counts while the week has fewer matching days. */
  pathFocus?: PathFocus;
  /** Activities that can still be planned in this round (`rank` sets them); `balance` compares with these. */
  rivals?: readonly ActivityType[];
  /** The days each of them can still be on in this round (`rank` sets them too). */
  daysOf?: ReadonlyMap<Id, ReadonlySet<number>>;
}

/** The days every activity can still be on. */
export function daysByActivity(possible: readonly Candidate[]): Map<Id, Set<number>> {
  const days = new Map<Id, Set<number>>();
  for (const c of possible) days.set(c.activity.id, (days.get(c.activity.id) ?? new Set()).add(dayIndexOf(c.start)));
  return days;
}

/** Complement needs this week still leaves open (hobbies count as done regularly). */
export function openNeeds(ctx: ScoreContext): OpenComplement[] {
  const ids = [...ctx.week.profile.hobbies, ...ctx.week.done.flatMap((d) => (d.activity ? [d.activity.id] : []))];
  return openComplements(ids, ctx.catalogue, ctx.rules);
}

/** Parts of the goal in front (#320) this week still has too few sessions for. */
export const openAim = ({
  week,
  catalogue,
  rules,
}: Pick<ScoreContext, 'week' | 'catalogue' | 'rules'>): AimPartState[] =>
  openParts(
    partStates(
      aimParts(week.profile, catalogue, rules, week.forNumber),
      week.done.map((d) => ({ activity: d.activity, done: false })),
      rules,
    ),
  );
export const fillsAim = (a: ActivityType, ctx: ScoreContext): AimPartState | undefined =>
  openAim(ctx).find((p) => servesPart(p, a, ctx.rules));

const weekdayOf = (minute: number): number => ((dayIndexOf(minute) % 7) + 7) % 7;

/** Weeks back that make a weekday the usual one (a product choice). */
const HABIT_WEEKS = 2;

const lately = (week: ProfileWeek, activityId: string): number[] =>
  week.past
    .filter((d) => d.activity?.id === activityId && d.start >= -HABIT_WEEKS * WEEK_MIN)
    .map((d) => weekdayOf(d.start));
/** Whether the person did this on the same weekday lately. */
export const isHabit = (week: ProfileWeek, activityId: string, start: number): boolean =>
  lately(week, activityId).includes(weekdayOf(start));

/** So few days make a sport hard to place (a product choice). */
const FEW_DAYS = 2;

/** How much one session of an activity weighs against the others, from the person's own "more" and "less". */
const MIX_SHARE = { more: 2, less: 0.5, off: 1 } as const;

/** How much a session of the last weeks weighs against one of this week. */
const EARLIER_TURN = 0.5;

/** This week's sessions the balance counts for an option: the same activity for a hobby, else the same category. */
function alreadyThere(week: ProfileWeek, activity: ActivityType): number {
  const hobby = week.profile.hobbies.includes(activity.id);
  return week.done.filter((d) => (hobby ? d.activity?.id === activity.id : d.activity?.category === activity.category))
    .length;
}

/**
 * What the person chose for an activity; the sport of the goal in front counts as "more" unless they said otherwise
 * (#288), as long as the goal wants it more than once a week (#347).
 */
function amountOf({ profile, forNumber }: ProfileWeek, activityId: string): MixAmount | undefined {
  const own = profile.activityMix?.find((m) => m.activityTypeId === activityId)?.amount;
  const lead = leadingSport(profile, forNumber);
  return own ?? (lead?.id === activityId && lead.wants > 1 ? 'more' : undefined);
}

/**
 * How far an activity is ahead of the others (#134): 1 for the one whose turn it is, less the more sessions it already
 * has beyond its share, so the person's activities share the week instead of one filling it. "More" gives an activity
 * twice the share, "less" half of it. What had its turn in the last weeks waits a little for what had none, so with more
 * activities than sessions every one of them comes up (owner decision 28.12.2026).
 */
export function balance(week: ProfileWeek, activity: ActivityType, rivals: readonly ActivityType[]): number {
  const liked = (a: ActivityType) => week.profile.hobbies.includes(a.id);
  const turn = (a: ActivityType, earlier: number) => {
    const amount = amountOf(week, a.id);
    return (alreadyThere(week, a) + 1 + earlier) / (amount ? MIX_SHARE[amount] : 1);
  };
  // Earlier weeks only count among the person's own activities; what Weekbeat adds is weighed by this week alone.
  const lead = (other: ActivityType) => {
    const earlier = (a: ActivityType) =>
      liked(activity) && liked(other) ? EARLIER_TURN * (week.turns.get(a.id) ?? 0) : 0;
    return turn(activity, earlier(activity)) - turn(other, earlier(other));
  };
  return 1 / (1 + Math.max(0, ...rivals.map(lead)));
}

/**
 * What the person chose themselves: a hobby, their own programme, or an activity they want more of. An activity they
 * want less of does not go first, even when it is a hobby.
 */
function chosen(week: ProfileWeek, activityId: string | undefined, programmeId: string | undefined): boolean {
  if (programmeId) return true;
  const amount = activityId === undefined ? undefined : amountOf(week, activityId);
  if (amount) return amount === 'more';
  return activityId !== undefined && week.profile.hobbies.includes(activityId);
}

/**
 * Whether it is this option's turn next to what the person chose: their own activities always, the ones Weekbeat adds
 * (complements, workouts) only while the week has fewer of them than of the person's own. So a ride comes before the
 * run that balances it, and three sessions are two rides and one other, not one ride and two others. While something
 * they chose has not come up this week and still fits, that goes first (#230): six sports of their own need no seventh.
 */
function ownTurn(c: Candidate, ctx: ScoreContext): boolean {
  const { week, rivals = [] } = ctx;
  if (chosen(week, c.activity.id, c.programme?.id)) return true;
  // A goal of its own (#210) is the person's choice too.
  if (week.profile.goals.some((g) => isNamed(g) && counts(g, c.activity))) return true;
  const waits = (a: ActivityType) => chosen(week, a.id, undefined) && !week.done.some((d) => d.activity?.id === a.id);
  // What the goal in front still lacks need not wait for the last of six sports (#320).
  if (rivals.some(waits) && !fillsAim(c.activity, ctx)) return false;
  const own = week.done.filter((d) => chosen(week, d.activity?.id, d.programmeId)).length;
  return week.done.length - own < own;
}

/** Days between two sessions when the week's sessions are spread evenly; at least one free day in between. */
function evenGap(goals: readonly WeeklyGoal[]): number {
  const sessions = goals.filter((g) => g.kind === 'sessions');
  const all = isMix(goals)
    ? sessionsAsked(goals)
    : (sessions.find((g) => !g.categories)?.target ?? sessions.reduce((sum, g) => sum + g.target, 0));
  return all > 0 ? Math.max(2, Math.floor(7 / all)) : 2;
}

const TERM_FNS: Record<Term, (c: Candidate, ctx: ScoreContext) => number> = {
  /** Share of the still unmet goals this session counts toward. */
  goalFit: (c, ctx) => {
    const unmet = unmetGoals(ctx.week);
    return unmet.length === 0 ? 0 : unmet.filter((g) => counts(g, c.activity)).length / unmet.length;
  },
  /** Same activity, place and start as a household member: train together. */
  together: (c) => (c.withProfileIds?.length ? 1 : 0),
  /**
   * A session of the person's own programme (e.g. a Coach day); half as much off the days the programme is set to
   * now, so keeping them wins unless another day fits clearly better.
   */
  programme: (c) => {
    if (c.origin !== 'programme') return 0;
    const days = c.programme?.weekdays;
    return !days?.length || days.includes((dayIndexOf(c.start) + 1) as Weekday) ? 1 : 0.5;
  },
  /** Adds a day toward the open step of the person's active path (e.g. a second strength day). */
  path: (c, ctx) => {
    const f = ctx.pathFocus;
    return f && focusDays(ctx.week, f) < f.days && addsFocusDay(ctx.week, f, c.activity, c.start) ? 1 : 0;
  },
  /** Covers a complement need from the knowledge base (e.g. strength next to MTB). */
  complement: (c, ctx) => (openNeeds(ctx).some((n) => n.candidates.some((a) => a.id === c.activity.id)) ? 1 : 0),
  /** Something the goal in front still lacks this week (#320). */
  aim: (c, ctx) => (fillsAim(c.activity, ctx) ? 1 : 0),
  /**
   * The weekday it was on lately, so weeks look alike. It only steers the day: what had none lately scores the same, or
   * the things of last week would come up again and again.
   */
  habit: (c, ctx) =>
    lately(ctx.week, c.activity.id).length === 0 || isHabit(ctx.week, c.activity.id, c.start) ? 1 : 0,
  /**
   * Leaves the one or two days something else they like can be on (#320): bouldering goes into the dark evening, so the ride
   * gets the Saturday with daylight.
   */
  room: (c, ctx) => {
    const day = dayIndexOf(c.start);
    const elsewhere = [...(ctx.daysOf?.get(c.activity.id) ?? [])].some((d) => d !== day);
    const waits = (id: Id) =>
      id !== c.activity.id &&
      ctx.week.profile.hobbies.includes(id) &&
      !ctx.week.done.some((d) => d.activity?.id === id);
    const scarce = [...(ctx.daysOf ?? [])].some(([id, days]) => days.size <= FEW_DAYS && days.has(day) && waits(id));
    return elsewhere && scarce ? -1 : 0;
  },
  /** A category the week does not have yet. */
  variety: (c, ctx) => (ctx.week.done.some((d) => d.activity?.category === c.activity.category) ? 0 : 1),
  /** Shares the week between the person's activities; their own programme's sessions are never held back. */
  balance: (c, ctx) => (c.origin === 'programme' ? 1 : balance(ctx.week, c.activity, ctx.rivals ?? [])),
  /** The place is covered by one of the person's memberships. */
  membership: (c, ctx) => (c.place?.membershipIds.some((id) => ctx.week.membershipIds.has(id)) ? 1 : 0),
  /** The person's own activities first; what Weekbeat adds never outnumbers them. A step of their path is their choice. */
  own: (c, ctx) => (ownTurn(c, ctx) || TERM_FNS.path(c, ctx) > 0 ? 1 : 0),
  /** Days to the nearest other session of the week, up to an even spread; a soft preference, not a recovery rule. */
  spread: (c, ctx) => {
    const day = dayIndexOf(c.start);
    const nearest = Math.min(...ctx.week.done.map((d) => Math.abs(dayIndexOf(d.start) - day)));
    const gap = evenGap(ctx.week.profile.goals);
    return Math.min(nearest, gap) / gap;
  },
  /** Share of the time spent training rather than travelling. */
  distance: (c) => c.durationMin / (c.durationMin + 2 * travelTo(c.place, c.workBreak)),
  /** What the person said about their patterns (#138): times that suit them, times that don't, company. */
  rhythm: (c, ctx) => {
    const followed = followedPatterns(ctx.week.profile);
    if (followed.size === 0) return 0;
    const at = (good: boolean) =>
      followed.has(slotPatternId(good, dayIndexOf(c.start), dayPartOf(Math.floor((c.start % DAY_MIN) / 60))));
    if (at(true) || (c.withProfileIds?.length && followed.has(TOGETHER_PATTERN))) return 1;
    return at(false) ? 0 : 0.5;
  },
};

export function scoreTerms(c: Candidate, ctx: ScoreContext, weights: ScoringWeights): ScoreTerm[] {
  return TERMS.map((term) => {
    const value = TERM_FNS[term](c, ctx);
    return { term, value, weighted: value * weights[term] };
  });
}

export function total(terms: readonly ScoreTerm[]): number {
  return terms.reduce((sum, t) => sum + t.weighted, 0);
}
