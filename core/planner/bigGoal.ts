import {
  bigGoalOf,
  latelyFor,
  leadsTo,
  longKm,
  taperShare,
  trainingFor,
  weeksTo,
  type Lately,
} from '../model/bigGoal.ts';
import { goalCovers, kmAt, roundKm, sessionsAsked } from '../model/goals.ts';
import { isPaused } from '../model/health.ts';
import type { ActivityType, BigGoal, Effort, I18nText, PlannedSession } from '../model/types.ts';
import type { Option } from './candidates.ts';
import { SHORT_VARIANT_MIN } from './skips.ts';
import { DAY_MIN, WEEK_MIN, dayIndexOf, isoAt, minuteOfWeek } from './time.ts';
import type { Candidate, PlanInput, PlanNote } from './types.ts';
import type { ProfileWeek } from './week.ts';
import { WEEKDAYS, amountText } from './why.ts';

/**
 * The way to a big goal (#230) inside one week: one longer session, the others of that sport easy or brisk, less before
 * the day, and the day itself. How far the longer one goes comes from sourced rules (`core/model/bigGoal.ts`); the numbers
 * here are product choices, not training rules. The weekly goal still says how many sessions there are.
 */

/** The others stay clearly shorter than the long one. */
const OTHERS_SHARE = 0.75;
/** A long session that finds only half its time is no long session any more. */
const LEAST_SHARE = 0.5;
const STEP_MIN = 15;
/** The day starts in the morning until the person says otherwise, and ends before midnight. */
const DAY_FROM = 9 * 60;
const DAY_LONGEST = 14 * 60;
/** So far back an outing still explains why the long session is shorter now, and so much shorter it has to be. */
const EARLIER_DAYS = 120;
const CLEARLY_LESS = 0.75;

export interface Way {
  goal: BigGoal;
  /** What gets planned on the way. */
  activity: ActivityType;
  weeks: number;
  lately: Lately;
  /** The furthest outing of the last months, when it was clearly further than of late (after a break). */
  earlier?: number;
  /** Kilometres of this week's long session; none in the week of the day itself, or while nobody knows where to start. */
  km?: number;
}

const upTo5 = (min: number) => Math.max(5, Math.ceil(min / 5 - 1e-6) * 5);

/** How far they got in one go over the last months, from their outings and what they entered with the goal; 0 when unknown. */
function furthestBefore(goal: BigGoal, week: ProfileWeek, input: PlanInput, lately: Lately): number {
  const counts = (start: number) => start < 0 && start >= -EARLIER_DAYS * DAY_MIN;
  return roundKm(
    Math.max(
      0,
      ...week.past
        .filter((d) => leadsTo(goal, d.activity?.id) && counts(d.start))
        .map((d) => d.distanceKm ?? d.durationMin / lately.pace),
      ...(counts(minuteOfWeek(goal.since, input.weekStart)) ? [goal.from.distanceKm] : []),
    ),
  );
}

/** Undefined without a big goal, once its day is over, and while the person rests that sport. */
export function wayOf(week: ProfileWeek, input: PlanInput): Way | undefined {
  const goal = bigGoalOf(week.profile, input.weekStart);
  if (!goal || (input.notBefore !== undefined && input.notBefore.slice(0, 10) > goal.date)) return undefined;
  const activity = input.catalogue.find((a) => a.id === trainingFor(goal));
  if (!activity || !week.profile.hobbies.includes(activity.id)) return undefined;
  const weeks = weeksTo(goal, input.weekStart);
  const lately = latelyFor(
    goal,
    week.profile.id,
    { logs: input.logs, sessions: input.anchors, now: input.notBefore },
    input.weekStart,
    input.rules,
  );
  const km = lately.km === undefined ? undefined : longKm(goal, lately.km, weeks, input.rules);
  const earlier = furthestBefore(goal, week, input, lately);
  return {
    goal,
    activity,
    weeks,
    lately,
    ...(km !== undefined ? { km } : {}),
    ...(km !== undefined && km < earlier * CLEARLY_LESS ? { earlier } : {}),
  };
}

/** The day itself, as a session of its own; not when it was answered already, was logged, or lies in a pause. */
export function goalDay(
  way: Way,
  week: ProfileWeek,
  input: PlanInput,
): { session: PlannedSession; activity: ActivityType; start: number } | undefined {
  const { goal, lately } = way;
  const activity = input.catalogue.find((a) => a.id === goal.activityTypeId);
  const start = minuteOfWeek(goal.date, input.weekStart) + DAY_FROM;
  if (!activity || way.weeks !== 0) return undefined;
  if (input.notBefore !== undefined && start < minuteOfWeek(input.notBefore, input.weekStart)) return undefined;
  const id = `goal:${week.profile.id}:${goal.date}`;
  if (input.anchors.some((s) => s.id === id) || isPaused(week.profile, goal.date)) return undefined;
  if (week.done.some((d) => leadsTo(goal, d.activity?.id) && dayIndexOf(d.start) === dayIndexOf(start)))
    return undefined;
  return {
    session: {
      id,
      profileId: week.profile.id,
      activityTypeId: goal.activityTypeId,
      start: isoAt(input.weekStart, start),
      durationMin: Math.min(DAY_LONGEST, upTo5(goal.distanceKm * lately.pace)),
      distanceKm: goal.distanceKm,
      why: goal.name
        ? { de: `Dein großes Ziel: ${goal.name}.`, en: `Your big goal: ${goal.name}.` }
        : { de: 'Dein großes Ziel.', en: 'Your big goal.' },
      status: 'proposed',
    },
    activity,
    start,
  };
}

/** Whether the week still wants its long session: once a week, inside the weekly goal, not in a quieter week. */
export function wantsLong(
  way: Way,
  week: ProfileWeek,
  input: PlanInput,
  unmet: ProfileWeek['profile']['goals'],
): boolean {
  if (way.weeks < 1 || week.quiet) return false;
  const { goals, id } = week.profile;
  if (goals.some((g) => goalCovers(g, way.activity)) && !unmet.some((g) => goalCovers(g, way.activity))) return false;
  // Let go counts as answered: it is not proposed twice.
  const asked = input.anchors.some((s) => {
    const m = minuteOfWeek(s.start, input.weekStart);
    return s.profileId === id && s.effort === 'long' && m >= 0 && m < WEEK_MIN;
  });
  const far = Math.min(way.km ?? Infinity, way.lately.km ?? Infinity);
  return !asked && !week.done.some((d) => leadsTo(way.goal, d.activity?.id) && (d.distanceKm ?? 0) >= far);
}

/** The long session at its full length first, then shorter ones for a week without that much free time. */
export function longOptions(way: Way): Option[] {
  const full = upTo5(way.km! * way.lately.pace);
  const long = { activity: way.activity, equipment: [], origin: 'hobby' as const, effort: 'long' as const };
  const options: Option[] = [{ ...long, durationMin: full, distanceKm: way.km! }];
  for (let min = Math.floor((full - 1) / STEP_MIN) * STEP_MIN; min >= full * LEAST_SHARE; min -= STEP_MIN)
    options.push({ ...long, durationMin: min, distanceKm: roundKm(min / way.lately.pace) });
  return options;
}

const others = (way: Way, week: ProfileWeek) =>
  week.done.filter((d) => leadsTo(way.goal, d.activity?.id) && d.effort !== 'long');

/** At most one brisk session a week, every other week when there is room for one only; none for beginners or after a break. */
function effortOf(way: Way, week: ProfileWeek): Effort {
  const rest = others(way, week);
  if (week.quiet || week.profile.level === 'beginner' || way.lately.km === undefined) return 'easy';
  if (rest.some((d) => d.effort === 'brisk')) return 'easy';
  return rest.length > 0 || way.weeks % 2 === 0 ? 'brisk' : 'easy';
}

/** The other sessions of the sport on the way: a kind each, shorter than the long one, and less of them before the day. */
export function onTheWay(way: Way, week: ProfileWeek, input: PlanInput, options: readonly Option[]): Option[] {
  const longest = upTo5((way.km ?? way.lately.km ?? Infinity) * way.lately.pace);
  return options.map((o) => {
    if (o.activity.id !== way.activity.id || o.programme || o.workout) return o;
    const most = way.weeks === 1 ? longest : longest * OTHERS_SHARE;
    const min = Math.min(o.durationMin, most) * taperShare(way.weeks, input.rules);
    const durationMin = Math.min(o.durationMin, Math.max(SHORT_VARIANT_MIN, upTo5(min)));
    return { ...o, ...kmAt(o, durationMin), durationMin, effort: effortOf(way, week) };
  });
}

/** Whether another session of the sport comes before the rest: one next to the long one, in a week with room for it. */
export const wantsMore = (way: Way, week: ProfileWeek, input: PlanInput): boolean =>
  sessionsAsked(week.profile.goals) >= 3 &&
  others(way, week).length === 0 &&
  !input.programmes.some((p) => p.profileId === week.profile.id);

/** What easy and brisk feel like, from the talk test (`cdc-talk-test`). */
export const EFFORT_TEXT: Record<Exclude<Effort, 'long'>, I18nText> = {
  easy: { de: ' Locker: Du kannst dich dabei unterhalten.', en: ' Easy: you can still hold a conversation.' },
  brisk: { de: ' Flott: Es reicht nur noch für ein paar Worte.', en: ' Brisk: you only manage a few words.' },
};

export function longWhy(way: Way, c: Candidate): I18nText {
  const day = WEEKDAYS[dayIndexOf(c.start)]!;
  const lately = way.lately.km ?? 0;
  const [km, before] = [amountText(c.distanceKm ?? 0), amountText(lately)];
  const why: I18nText =
    c.distanceKm !== way.km
      ? { de: 'So weit, wie deine freie Zeit reicht.', en: 'As far as your free time goes.' }
      : way.weeks === 1
        ? { de: 'Kürzer als zuletzt, dein großer Tag ist nah.', en: 'Shorter than lately, your big day is close.' }
        : way.earlier !== undefined
          ? {
              de: `Früher waren es ${amountText(way.earlier).de}, zuletzt ${before.de}. Darum geht es kürzer wieder los.`,
              en: `Earlier it was ${amountText(way.earlier).en}, lately ${before.en}. So it starts shorter again.`,
            }
          : way.km! > lately
            ? { de: `Zuletzt waren es ${before.de}.`, en: `Lately it was ${before.en}.` }
            : { de: 'So weit wie zuletzt.', en: 'As far as lately.' };
  return {
    de: `${way.activity.name.de} am ${day.de}: deine lange Einheit, ${km.de} km. ${why.de} In ruhigem Tempo.`,
    en: `${way.activity.name.en} on ${day.en}: your long session, ${km.en} km. ${why.en} At an easy pace.`,
  };
}

/** Instead of a long session built on an old number (#258): what Weekbeat needs to know first. */
export const unknownNote = (week: ProfileWeek): PlanNote => ({
  kind: 'long-unknown',
  profileId: week.profile.id,
  text: {
    de: 'Dein großes Ziel: Weekbeat weiß nicht, wie weit du in letzter Zeit am Stück gekommen bist, und plant deshalb keine lange Einheit. Trag es unter „Großes Ziel“ ein. Warst du länger nicht unterwegs, geht es ab deiner nächsten Einheit weiter.',
    en: 'Your big goal: Weekbeat does not know how far you got in one go lately, so it plans no long session. Add it under “Big goal”. If you have not been out for a while, it goes on from your next session.',
  },
});

/** Said once, while there is a whole week to find the time in. */
export function longNote(way: Way, week: ProfileWeek, input: PlanInput, picked?: Candidate): PlanNote[] {
  if (picked?.distanceKm === way.km) return [];
  if (input.notBefore !== undefined && minuteOfWeek(input.notBefore, input.weekStart) >= DAY_MIN) return [];
  const [km, fits] = [amountText(way.km!), amountText(picked?.distanceKm ?? 0)];
  const hours = roundKm(upTo5(way.km! * way.lately.pace) / 60);
  const h = amountText(hours);
  return [
    {
      kind: 'long-short',
      profileId: week.profile.id,
      text: picked
        ? {
            de: `Für dein großes Ziel passen ${fits.de} von ${km.de} km am Stück in deine freien Zeiten. Für alles brauchst du etwa ${h.de} Stunden an einem Tag.`,
            en: `For your big goal, ${fits.en} of ${km.en} km in one go fit into your free time. All of it takes about ${h.en} hours on one day.`,
          }
        : {
            de: `Für dein großes Ziel fehlt diese Woche ein freies Stück für ${km.de} km, etwa ${h.de} Stunden an einem Tag.`,
            en: `Your big goal needs a free stretch for ${km.en} km this week, about ${h.en} hours on one day.`,
          },
    },
  ];
}
