import type { Aim, BigGoal, Id, IsoDate, KnowledgeRule, LoggedActivity, PlannedSession, Profile } from './types.ts';
import { roundKm } from './goals.ts';
import { distanceOf } from './merge.ts';
import { toIsoDate, weekOf } from '../week.ts';

/**
 * A big goal (#230): a distance on a day the person chose, e.g. a long ride in summer. The way there is worked out
 * again every week from what the person really did, so a missed week shifts it without anyone having to catch up.
 */

/** Hikes of every length lead to a hike, and rides at every pace to a ride. The first one is what gets planned. */
const FAMILIES: readonly (readonly Id[])[] = [
  ['hiking', 'day-hike', 'trekking'],
  ['cycling', 'cycling-easy'],
];
const familyOf = (activityTypeId: Id): readonly Id[] =>
  FAMILIES.find((f) => f.includes(activityTypeId)) ?? [activityTypeId];

/** The activity planned on the way: hikes for a trek, otherwise the goal's own. */
export const trainingFor = (goal: Pick<BigGoal, 'activityTypeId'>): Id => familyOf(goal.activityTypeId)[0]!;
/** Whether an outing counts as one toward the goal. */
export const leadsTo = (goal: Pick<BigGoal, 'activityTypeId'>, activityTypeId: Id | undefined): boolean =>
  activityTypeId !== undefined && familyOf(goal.activityTypeId).includes(activityTypeId);

/**
 * A day together with its distance (#321): both name the date, the sport and what it is called. The distance steers the
 * weeks, so its date and sport count; a name of the goal's own comes first.
 */
export function dayWith(aim: Aim, big: BigGoal): Aim {
  const day: Aim = { ...aim, until: big.date, activityTypeId: big.activityTypeId };
  const name = aim.name ?? big.name;
  if (name) day.name = name;
  else delete day.name;
  return day;
}

const dayDate = (d: IsoDate): Date => new Date(`${d}T12:00`);
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(dayDate(d))[0]!);
const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = dayDate(d);
  x.setDate(x.getDate() + n);
  return toIsoDate(x);
};
const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((dayDate(b).getTime() - dayDate(a).getTime()) / 86_400_000);

/** How far ahead a big goal may lie. */
export const MAX_WEEKS = 104;

/** Whole weeks from the week of `day` to the week of the goal: 0 in its own week, below 0 afterwards. */
export const weeksTo = (goal: Pick<BigGoal, 'date'>, day: IsoDate): number =>
  daysBetween(mondayOf(day), mondayOf(goal.date)) / 7;

/** The weeks before the date with less in them, the last one included (a product choice inside the rule's 21 days). */
export const TAPER_WEEKS = 2;

/** What the knowledge base says about the way; without its rules nothing grows and nothing gets less. */
function rulesOf(rules: readonly KnowledgeRule[]) {
  const step = rules.find((r) => r.part === 'long-session');
  const taper = rules.find((r) => r.part === 'taper');
  return {
    growth: step ? step.data.maxIncreasePercent / 100 : 0,
    days: step?.data.windowDays ?? 30,
    cut: taper ? [taper.data.volumeCutPercent.max / 100, taper.data.volumeCutPercent.min / 100] : [0, 0],
  };
}

/** Share of the usual length that is left with `weeks` to go: 1 until the last two weeks, then less and less. */
export const taperShare = (weeks: number, rules: readonly KnowledgeRule[]): number =>
  weeks >= 0 && weeks < TAPER_WEEKS ? 1 - rulesOf(rules).cut[weeks]! : 1;

/** Kilometres nobody has to squint at: tenths for short ones, halves below 30, whole ones above. Never above `most`. */
const tidy = (km: number, most = km): number => {
  const step = km < 10 ? 0.1 : km < 30 ? 0.5 : 1;
  const near = Math.round(km / step) * step;
  return roundKm(near <= most + 1e-6 ? near : Math.floor(km / step + 1e-6) * step);
};

/**
 * The longer session of a week with `weeks` to go. It grows evenly over the weeks that are left, never by more than the
 * rule's step over the longest one of late, and never past the goal. Undefined in the week of the day itself.
 */
export function longKm(
  goal: Pick<BigGoal, 'distanceKm'>,
  longest: number,
  weeks: number,
  rules: readonly KnowledgeRule[],
): number | undefined {
  if (weeks < 1) return undefined;
  const now = Math.min(longest, goal.distanceKm);
  if (weeks < TAPER_WEEKS) return tidy(now * taperShare(weeks, rules));
  const left = weeks - TAPER_WEEKS + 1;
  const even = (goal.distanceKm / now) ** (1 / left);
  const most = now * (1 + rulesOf(rules).growth);
  const next = Math.min(now * even, most);
  return next >= goal.distanceKm - 1e-6 ? goal.distanceKm : tidy(next, Math.min(most, goal.distanceKm));
}

export interface WayWeek {
  /** Its Monday. */
  week: IsoDate;
  km: number;
  kind: 'grow' | 'less' | 'day';
}

/** How the way looks from here if every week works out: one entry per week, the day itself last. */
export function wayTo(
  goal: Pick<BigGoal, 'distanceKm' | 'date'>,
  longest: number,
  from: IsoDate,
  rules: readonly KnowledgeRule[],
): WayWeek[] {
  const start = mondayOf(from);
  const total = Math.min(weeksTo(goal, start), MAX_WEEKS);
  const way: WayWeek[] = [];
  let best = longest;
  for (let i = 0; i <= total; i++) {
    const weeks = total - i;
    const km = longKm(goal, best, weeks, rules);
    const week = addDays(start, i * 7);
    if (km === undefined) way.push({ week, km: goal.distanceKm, kind: 'day' });
    else if (weeks < TAPER_WEEKS) way.push({ week, km, kind: 'less' });
    else {
      way.push({ week, km, kind: 'grow' });
      best = Math.max(best, km);
    }
  }
  return way;
}

/** The longest session on a way: how far the person will have gone before the day. */
export const furthest = (way: readonly WayWeek[]): number =>
  Math.max(0, ...way.filter((w) => w.kind === 'grow').map((w) => w.km));

export interface Lately {
  /** The longest outing of the rule's last days; undefined when nothing says how far the person got in them (#258). */
  km?: number;
  /** Minutes per kilometre. */
  pace: number;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** From when on an outing or an entry still says where the person stands for the week of `weekStart`. */
const recentSince = (weekStart: IsoDate, rules: readonly KnowledgeRule[]): IsoDate =>
  addDays(weekStart, -rulesOf(rules).days);

/** Whether what they entered with the goal still counts, this week and in the suggestion for the next one. */
export const entryCounts = (goal: Pick<BigGoal, 'since'>, today: IsoDate, rules: readonly KnowledgeRule[]): boolean =>
  goal.since >= recentSince(addDays(mondayOf(today), 7), rules);

/**
 * Where the person stands before the week of `weekStart`: the longest outing of the rule's last days, from their logs, from
 * sessions still planned until then, or from what they entered with the goal while that is as recent. An older entry says
 * nothing about now, so nothing grows from it (#258). A first outing in the week itself counts when there is no other.
 * Nobody knows yet what happens before a week further ahead: it goes by where the person stands for the next one.
 */
export function latelyFor(
  goal: BigGoal,
  profileId: Id,
  { logs, sessions, now }: { logs: readonly LoggedActivity[]; sessions: readonly PlannedSession[]; now?: string },
  weekStart: IsoDate,
  rules: readonly KnowledgeRule[],
): Lately {
  const next = now === undefined ? weekStart : addDays(mondayOf(now.slice(0, 10)), 7);
  const since = recentSince(weekStart < next ? weekStart : next, rules);
  const mine = (x: { profileId: Id; activityTypeId: Id; start: string }, until = weekStart) =>
    x.profileId === profileId && leadsTo(goal, x.activityTypeId) && x.start >= since && x.start < until;
  const own = goal.from.durationMin / goal.from.distanceKm;
  const outingsUntil = (until: IsoDate) =>
    logs
      .filter((l) => !l.mergedIntoId && !l.micro && l.durationMin > 0 && mine(l, until))
      .map((l) => ({
        min: l.durationMin,
        km: distanceOf(logs.filter((o) => o.id === l.id || o.mergedIntoId === l.id)),
      }));
  const planned = sessions.filter((s) => s.status === 'accepted' && mine(s) && now !== undefined && s.start >= now);
  const entered = goal.since >= since ? [goal.from.distanceKm] : [];
  const before = outingsUntil(weekStart);
  const outings = before.length + planned.length + entered.length > 0 ? before : outingsUntil(addDays(weekStart, 7));
  const paces = outings.flatMap((o) => (o.km ? [o.min / o.km] : []));
  const pace = paces.length > 0 ? median(paces) : own;
  const known = [
    ...outings.map((o) => o.km ?? o.min / pace),
    ...planned.map((s) => s.distanceKm ?? s.durationMin / pace),
    ...entered,
  ];
  return { pace, ...(known.length > 0 ? { km: roundKm(Math.max(...known)) } : {}) };
}

/** The big goal while it is still ahead (or today), for the week that starts on `weekStart`. */
export const bigGoalOf = (profile: Pick<Profile, 'bigGoal'>, weekStart: IsoDate): BigGoal | undefined =>
  profile.bigGoal && weeksTo(profile.bigGoal, weekStart) >= 0 ? profile.bigGoal : undefined;
