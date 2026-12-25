import { openComplements, type OpenComplement } from '../knowledge.ts';
import { TOGETHER_PATTERN, dayPartOf, followedPatterns, slotPatternId } from '../model/patterns.ts';
import type { ActivityType, KnowledgeRule, Weekday, WeeklyGoal } from '../model/types.ts';
import { addsFocusDay, focusDays } from './path.ts';
import { DAY_MIN, dayIndexOf } from './time.ts';
import { type Candidate, type PathFocus, type ScoreTerm, type ScoringWeights, TERMS, type Term } from './types.ts';
import { travelTo } from './workBreak.ts';
import type { Done, ProfileWeek } from './week.ts';

/** Step 3, scoring: each term is a small function returning 0…1; the weighted sum ranks candidates. */

export function counts(goal: WeeklyGoal, activity: ActivityType | undefined): boolean {
  if (!goal.categories) return true;
  return !!activity && goal.categories.includes(activity.category);
}

export function progress(goal: WeeklyGoal, done: readonly Done[]): number {
  const relevant = done.filter((d) => counts(goal, d.activity));
  return goal.kind === 'sessions' ? relevant.length : relevant.reduce((sum, d) => sum + d.durationMin, 0);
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
}

/** Complement needs this week still leaves open (hobbies count as done regularly). */
export function openNeeds(ctx: ScoreContext): OpenComplement[] {
  const ids = [...ctx.week.profile.hobbies, ...ctx.week.done.flatMap((d) => (d.activity ? [d.activity.id] : []))];
  return openComplements(ids, ctx.catalogue, ctx.rules);
}

/** How much one session of an activity weighs against the others, from the person's own "more" and "less". */
const MIX_SHARE = { more: 2, less: 0.5, off: 1 } as const;

/** This week's sessions the balance counts for an option: the same activity for a hobby, else the same category. */
function alreadyThere(week: ProfileWeek, activity: ActivityType): number {
  const hobby = week.profile.hobbies.includes(activity.id);
  return week.done.filter((d) => (hobby ? d.activity?.id === activity.id : d.activity?.category === activity.category))
    .length;
}

/**
 * How far an activity is ahead of the others (#134): 1 for the one whose turn it is, less the more sessions it already
 * has beyond its share, so the person's activities share the week instead of one filling it. "More" gives an activity
 * twice the share, "less" half of it.
 */
export function balance(week: ProfileWeek, activity: ActivityType, rivals: readonly ActivityType[]): number {
  const mix = new Map((week.profile.activityMix ?? []).map((m) => [m.activityTypeId, m.amount]));
  const turn = (a: ActivityType) => {
    const amount = mix.get(a.id);
    return (alreadyThere(week, a) + 1) / (amount ? MIX_SHARE[amount] : 1);
  };
  const own = turn(activity);
  const least = Math.min(own, ...rivals.map(turn));
  return 1 / (1 + own - least);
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
  /** A category the week does not have yet. */
  variety: (c, ctx) => (ctx.week.done.some((d) => d.activity?.category === c.activity.category) ? 0 : 1),
  /** Shares the week between the person's activities; their own programme's sessions are never held back. */
  balance: (c, ctx) => (c.origin === 'programme' ? 1 : balance(ctx.week, c.activity, ctx.rivals ?? [])),
  /** The place is covered by one of the person's memberships. */
  membership: (c, ctx) => (c.place?.membershipIds.some((id) => ctx.week.membershipIds.has(id)) ? 1 : 0),
  /** A day without another session. */
  spread: (c, ctx) => (ctx.week.done.some((d) => dayIndexOf(d.start) === dayIndexOf(c.start)) ? 0 : 1),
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
