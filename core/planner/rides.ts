import { roundKm } from '../model/goals.ts';
import type { ActivityType, Effort, I18nText, KnowledgeRule, PlannedSession } from '../model/types.ts';
import { type ConstraintContext, rejectionOf } from './constraints.ts';
import { SHORT_VARIANT_MIN } from './skips.ts';
import { DAY_MIN, WEEK_MIN, dayIndexOf } from './time.ts';
import type { Candidate, PlanInput } from './types.ts';
import type { Done, ProfileWeek } from './week.ts';

/**
 * Kinds of rides (#230): instead of the same ride three times, a longer one, a brisk one and easy ones. Runs once the
 * week is picked and only looks at the rides picked in this run. What the week holds in total stays the same. How far
 * the longer one may go and how many hard sessions a week has come from sourced rules; the other numbers are product
 * choices, not training rules.
 */

/** How much longer than the average the long ride wants to be. */
const LONGER = 1.3;
/** Warming up, 4 × 4 brisk minutes with easy ones between, and riding home. */
const BRISK_FROM_MIN = 40;
/** Rides this recent say that brisk is no jump from nothing. */
const RECENT_WEEKS = 4;
/** Cycling that is what it is already: easy by name, or a class with a pace of its own. */
const FIXED_KIND = new Set(['cycling-easy', 'indoor-cycling-class']);
/** Whether a ride of this activity can be a long, an easy or a brisk one. */
export const hasRideKinds = (a: ActivityType | undefined): boolean =>
  a?.category === 'cycling' && !FIXED_KIND.has(a.id);

/** Sports that are hard on most days, next to a class on the bike and a match on the ice. */
const HARD_CATEGORIES = new Set<string>(['hiit', 'ball', 'combat']);
const HARD_IDS = new Set(['indoor-cycling-class', 'ice-hockey']);
/** Among the ball sports, but a round of golf is a long walk. */
const NOT_HARD = new Set(['golf']);

/** A ride picked in this run; its candidate, session and place in the week change together. */
export interface PickedRide {
  c: Candidate;
  session: PlannedSession;
  done: Done;
}

export const BRISK_RIDE: I18nText = {
  de: ' Flott: Fahr dich in Ruhe ein, dann 4 × 4 Minuten so zügig, dass du nur noch ein paar Worte schaffst. Dazwischen locker, bis du wieder gut reden kannst.',
  en: ' Brisk: warm up at your ease, then 4 × 4 minutes fast enough that you only manage a few words. Easy in between, until you can talk well again.',
};
export const LONG_RIDE: I18nText = {
  de: ' Lang: heute etwas weiter, in ruhigem Tempo.',
  en: ' Long: a little further today, at an easy pace.',
};

const isRide = (d: { activity?: Done['activity'] }) => d.activity?.category === 'cycling';

/** Whether a session counts as a hard one for the `hard-sessions` rule. */
export const isHard = (d: Pick<Done, 'effort' | 'activity'>): boolean =>
  d.effort === 'brisk' ||
  (d.activity !== undefined &&
    !NOT_HARD.has(d.activity.id) &&
    (HARD_IDS.has(d.activity.id) || HARD_CATEGORIES.has(d.activity.category)));

const upTo5 = (min: number) => Math.ceil(min / 5 - 1e-6) * 5;
/** Minutes shared by `n` rides in steps of five, smallest first; their sum is exactly `sum`. */
export function inFives(sum: number, n: number): number[] {
  const least = Math.floor(sum / n / 5) * 5;
  let left = sum - least * n;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const more = Math.min(5, left);
    left -= more;
    out.unshift(least + more);
  }
  return out;
}
const upToTenth = (km: number) => Math.ceil(km * 10 - 1e-6) / 10;

interface Size {
  durationMin: number;
  distanceKm?: number;
}

function set(p: PickedRide, change: Partial<Size> & { effort?: Effort }): void {
  Object.assign(p.c, change);
  Object.assign(p.session, change);
  Object.assign(p.done, change);
}

/** The longest ride of this activity inside the rule's window, in minutes and kilometres. */
function longest(week: ProfileWeek, activityId: string, days: number): { min: number; km: number } {
  const rides = [...week.past, ...week.done].filter(
    (d) => !d.picked && d.activity?.id === activityId && d.start >= -days * DAY_MIN,
  );
  return {
    min: Math.max(0, ...rides.map((d) => d.durationMin)),
    km: Math.max(0, ...rides.map((d) => d.distanceKm ?? 0)),
  };
}

/** Makes one of several equal rides longer and the others shorter by as much. False when it has no room or no rule. */
function stretch(rides: readonly PickedRide[], week: ProfileWeek, input: PlanInput, cctx: ConstraintContext): boolean {
  const rule = input.rules.find((r) => r.part === 'long-session')?.data;
  const activity = rides[0]!.c.activity.id;
  if (!rule) return false;
  const before = longest(week, activity, rule.windowDays);
  const inKm = rides.every((p) => p.c.distanceKm !== undefined);
  // The length the person set themselves is the length; only kilometres are shared out by Weekbeat.
  if (!inKm && week.profile.preferredSessionMin !== undefined) return false;
  const size = (p: PickedRide) => (inKm ? p.c.distanceKm! : p.c.durationMin);
  const sum = rides.reduce((s, p) => s + size(p), 0);
  // What Weekbeat plans as the usual ride is no jump either.
  const most = Math.max(inKm ? before.km : before.min, ...rides.map(size)) * (1 + rule.maxIncreasePercent / 100);
  const wanted = Math.min((sum / rides.length) * LONGER, most);
  const others = rides.length - 1;
  let longer: Size;
  let shorter: Size[];
  if (inKm) {
    const pace = rides[0]!.c.durationMin / rides[0]!.c.distanceKm!;
    const at = (km: number): Size => ({ distanceKm: roundKm(km), durationMin: upTo5(km * pace) });
    const long = Math.floor(wanted * 10 + 1e-6) / 10;
    longer = at(long);
    shorter = Array.from({ length: others }, () => at(upToTenth((sum - long) / others)));
  } else {
    const long = Math.floor(wanted / 5 + 1e-6) * 5;
    longer = { durationMin: long };
    shorter = inFives(sum - long, others).map((durationMin) => ({ durationMin }));
  }
  // Rounded away, there is no long ride, and nobody sets off for ten minutes.
  if (longer.durationMin <= Math.max(...rides.map((p) => p.c.durationMin))) return false;
  if (shorter.some((x) => x.durationMin < SHORT_VARIANT_MIN)) return false;

  const room = (p: PickedRide) =>
    Math.max(0, ...week.windows.filter((w) => w.start <= p.c.start && p.c.start < w.end).map((w) => w.end - p.c.start));
  const pick = [...rides]
    .sort((a, b) => room(b) - room(a) || a.c.start - b.c.start)
    .filter((p) => !p.c.workBreak)
    .find((p) => {
      const around = { ...cctx, week: { ...week, done: week.done.filter((d) => d !== p.done) } };
      return rejectionOf({ ...p.c, ...longer }, around) === null;
    });
  if (!pick) return false;
  // Smallest first, and none gets longer than it was: its place in the day may have no room for that.
  const rest = rides
    .filter((p) => p !== pick)
    .sort((a, b) => a.c.durationMin - b.c.durationMin || a.c.start - b.c.start);
  if (rest.some((p, i) => shorter[i]!.durationMin > p.c.durationMin)) return false;
  set(pick, { ...longer, effort: 'long' });
  rest.forEach((p, i) => set(p, shorter[i]!));
  return true;
}

const daysApart = (a: Done, b: Done) => Math.abs(dayIndexOf(a.start) - dayIndexOf(b.start));

/** At most one brisk ride a week, never the day before or after another hard session, also across the week's ends. */
function brisk(
  picks: readonly PickedRide[],
  week: ProfileWeek,
  rules: readonly KnowledgeRule[],
  weekStart: string,
): void {
  const most = rules.find((r) => r.part === 'hard-sessions')?.data.maxPerWeek ?? 0;
  const { profile, done } = week;
  const hard = done.filter(isHard);
  if (profile.level === 'beginner' || week.quiet || hard.length >= most) return;
  if (hard.some((d) => d.effort === 'brisk')) return;
  if (!week.past.some((d) => isRide(d) && d.start >= -RECENT_WEEKS * WEEK_MIN)) return;
  // With two rides, only every other week: most of the riding stays easy.
  const weekNumber = Math.round(Date.parse(`${weekStart}T00:00Z`) / (7 * DAY_MIN * 60_000));
  if (done.filter(isRide).length < 3 && weekNumber % 2 === 0) return;
  const long = done.filter((d) => d.effort === 'long');
  const hardDays = [...hard, ...week.nextDoor.filter(isHard)];
  const free = picks
    .filter((p) => p.c.effort !== 'long' && p.c.durationMin >= BRISK_FROM_MIN)
    .filter((p) => hardDays.every((d) => daysApart(d, p.done) > 1));
  // Rather not right next to the long one.
  const pick = free.find((p) => long.every((d) => daysApart(d, p.done) > 1)) ?? free[0];
  if (pick) set(pick, { effort: 'brisk' });
}

/** Gives the rides of this run their kinds. A week with a single ride stays as it is. */
export function rideKinds(
  all: readonly PickedRide[],
  week: ProfileWeek,
  input: PlanInput,
  cctx: ConstraintContext,
): void {
  if (week.done.filter(isRide).length < 2) return;
  const rides = all
    .filter(({ c }) => hasRideKinds(c.activity))
    // Programmes and shared rides are as they were agreed.
    .filter(({ c }) => c.origin !== 'programme' && !c.withProfileIds?.length)
    .sort((a, b) => a.c.start - b.c.start);
  if (rides.length === 0) return;
  const ids = [...new Set(rides.map((p) => p.c.activity.id))].sort();
  const same = ids.map((id) => rides.filter((p) => p.c.activity.id === id)).sort((a, b) => b.length - a.length)[0]!;
  if (same.length > 1 && !week.quiet && !week.done.some((d) => d.effort === 'long')) stretch(same, week, input, cctx);
  brisk(rides, week, input.rules, input.weekStart);
  // "Easy" says something only next to another kind.
  if (!week.done.some((d) => isRide(d) && (d.effort === 'long' || d.effort === 'brisk'))) return;
  for (const p of rides) if (!p.c.effort) set(p, { effort: 'easy' });
}
