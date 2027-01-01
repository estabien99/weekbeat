import { adultWeeklyTarget, openComplements, startRule, strengthens } from '../knowledge.ts';
import {
  WORKOUT_TEMPLATES,
  buildWorkout,
  gearOf,
  goalCount,
  recentWorkouts,
  startWorkoutWith,
} from '../workouts/index.ts';
import type { ActivityType, KnowledgeRule, LoggedActivity, Place, Profile, Programme } from '../model/types.ts';
import { goalCovers, isMix, kmAt, sessionsAsked } from '../model/goals.ts';
import { dayOf, nextDay } from './ownPlan.ts';
import { isOwnPlan } from '../model/programmes.ts';
import { placeFits } from './constraints.ts';
import { mixLength, nextRound, usualRound } from './mix.ts';
import { matchesFocus, openFocus } from './path.ts';
import { journeyFocusOf } from './journey.ts';
import { openAim, progress, unmetGoals } from './score.ts';
import { isSeated, servesPart } from './aimParts.ts';
import { DAY_MIN, WEEK_MIN, dayIndexOf, hhmmToMin, subtract } from './time.ts';
import type { Candidate, Daylight, PlanInput, SharedSession } from './types.ts';
import { lightHours, needsDaylight } from './daylight.ts';
import { SHORT_VARIANT_MIN } from './skips.ts';
import { TURN_WEEKS, type ProfileWeek, type Stretch, occupied } from './week.ts';
import { fitsWorkBreak, travelTo } from './workBreak.ts';

/** Step 1, collect inputs: what the person could do this week, and where and when it would fit. */

export interface Option {
  activity: ActivityType;
  durationMin: number;
  /** Toward a kilometre goal (#210). */
  distanceKm?: number;
  effort?: Candidate['effort'];
  equipment: string[];
  /** Only at these places (programme sessions the person tied to places). */
  placeIds?: string[];
  /** Only at home, where the household's gear is. */
  atHome?: true;
  origin: Candidate['origin'];
  programme?: Programme;
  workout?: Candidate['workout'];
  planDay?: Candidate['planDay'];
}

/**
 * Session length for activities no programme sets: the person's own setting, else minutes goal ÷ sessions
 * goal when the profile has both. Undefined when neither exists (the planner then asks instead of guessing).
 */
export function sessionLength(profile: Profile): number | undefined {
  if (profile.preferredSessionMin !== undefined) return validLength(profile.preferredSessionMin);
  const whole = isMix(profile.goals) ? [] : profile.goals;
  const minutes = whole.find((g) => g.kind === 'minutes');
  const sessions = whole.find((g) => g.kind === 'sessions');
  if (minutes && sessions && sessions.target > 0) return validLength(Math.round(minutes.target / sessions.target));
  return undefined;
}

/** Lengths below one minute count as unknown, so the planner asks instead of planning empty sessions. */
function validLength(n: number): number | undefined {
  return Number.isFinite(n) && n >= 1 ? n : undefined;
}

/** The weekly minutes auto length aims for: the person's own minutes goal (all activities), else the WHO minimum. */
function minutesTarget(profile: Profile, rules: readonly KnowledgeRule[]): number | undefined {
  const own = profile.goals.find((g) => g.kind === 'minutes' && !g.categories && !g.activityTypeIds);
  return own ? own.target : adultWeeklyTarget(rules)?.moderateMinutes?.min;
}

/**
 * Auto length (issue #64), when the person set no length of their own: the minutes still open this week ÷ the
 * sessions still open toward their sessions goal, so a long MTB ride makes the other sessions shorter. Once the
 * minutes are reached, the whole target ÷ sessions goal. Sessions picked in this run do not count, so the order of the
 * picks never changes a length; a programme's sessions do, their length is set. Undefined without a sessions goal or when it is reached.
 */
export function autoLength(week: ProfileWeek, rules: readonly KnowledgeRule[]): number | undefined {
  const { goals } = week.profile;
  const full = minutesTarget(week.profile, rules);
  // An own minutes goal is halved already in a quiet week; the general minimum follows, or fewer sessions get longer.
  const own = goals.some((g) => g.kind === 'minutes' && !g.categories && !g.activityTypeIds);
  const part = own ? 1 : weekPart(week.profile, rules);
  const whole = startingTarget(week, rules, full === undefined ? undefined : full * part, part);
  const target = whole !== undefined && week.quiet && !own ? whole / 2 : whole;
  if (isMix(goals)) return target === undefined ? undefined : mixLength(goals, target);
  const sessions = goals.find((g) => g.kind === 'sessions' && !g.categories);
  if (!sessions || target === undefined || sessions.target <= 0) return undefined;
  if (progress(sessions, week.done) >= sessions.target) return undefined;
  const known = week.done.filter((d) => !d.picked);
  const openSessions = sessions.target - progress(sessions, known);
  const openMinutes = target - known.reduce((sum, d) => sum + d.durationMin, 0);
  const minutes = Math.round(openMinutes > 0 ? openMinutes / openSessions : target / sessions.target);
  // A small start shared over many sessions would leave less than the shortest one there is.
  return validLength(target < (full ?? 0) * part ? Math.max(SHORT_VARIANT_MIN, minutes) : minutes);
}

/**
 * How much of the general weekly minimum the sessions carry: all of it, unless somebody wants fewer sessions than the
 * minimum has training days. One session a week would otherwise have to be as long as the whole week.
 */
function weekPart({ goals }: Profile, rules: readonly KnowledgeRule[]): number {
  const days = adultWeeklyTarget(rules)?.strengthDaysMin ?? 1;
  return isMix(goals) ? 1 : Math.min(1, sessionsAsked(goals) / days);
}

/** Whether the lengths start small and grow (#288): somebody new to exercise who set no minutes of their own. */
const isStarting = ({ goals, level }: Profile): boolean =>
  level === 'beginner' && !goals.some((g) => g.kind === 'minutes' && !g.categories && !g.activityTypeIds);

/** What counts as "lately" while somebody grows: with more, each step would mostly look back at the smaller ones. */
const GROW_WEEKS = 2;
const GROW_LOGS = 3;

/**
 * The week's minutes for somebody new to exercise (#288): a small first week, then a little more than their usual week
 * lately, up to `whole`. Weeks without anything are left out, so a break never makes the next step bigger or smaller.
 */
function startingTarget(
  week: ProfileWeek,
  rules: readonly KnowledgeRule[],
  whole: number | undefined,
  part: number,
): number | undefined {
  const start = startRule(rules);
  if (whole === undefined || !start || !isStarting(week.profile)) return whole;
  const sums = new Map<number, number>();
  for (const d of week.past) {
    const ago = Math.ceil(-d.start / WEEK_MIN);
    if (ago <= TURN_WEEKS) sums.set(ago, (sums.get(ago) ?? 0) + d.durationMin);
  }
  const last = [...sums].sort(([a], [b]) => a - b).slice(0, GROW_WEEKS);
  const usual = last.length > 0 ? last.reduce((sum, [, min]) => sum + min, 0) / last.length : 0;
  const step = start.stepMinutes * Math.min(start.stepSessions, sessionsAsked(week.profile.goals));
  return Math.min(whole, Math.max(start.weeklyMinutes * part, usual + step));
}

/**
 * The person's own usual length for an activity: the median of their logs of it (undefined without logs), or of the
 * `latest` ones only.
 */
export function ownLength(
  profileId: string,
  activityId: string,
  logs: readonly LoggedActivity[],
  latest = Infinity,
): number | undefined {
  const mins = logs
    .filter((l) => l.profileId === profileId && l.activityTypeId === activityId && !l.mergedIntoId)
    .filter((l) => validLength(l.durationMin) !== undefined)
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, latest)
    .map((l) => l.durationMin)
    .sort((a, b) => a - b);
  if (mins.length === 0) return undefined;
  const mid = Math.floor(mins.length / 2);
  return mins.length % 2 ? mins[mid] : Math.round((mins[mid - 1]! + mins[mid]!) / 2);
}

/** Free stretches of the person's windows: busy blocks and this week's sessions (travel included) taken out. */
export function freeStretches(week: ProfileWeek): Stretch[] {
  const blocked = [...week.busy, ...week.done.map(occupied)];
  return week.windows.flatMap((w) =>
    subtract(w, blocked).map((f) => ({ ...f, ...(w.workBreak ? { workBreak: w.workBreak } : {}) })),
  );
}

export interface Options {
  options: Option[];
  /** Hobbies or complements were left out because no session length is known. */
  missingLength: boolean;
}

/**
 * `spare`: the length when none is known, for a session the person asks for. In auto mode a reached weekly goal leaves
 * no minutes to share, and what they never logged would have no length at all (#332).
 */
export function optionsFor(week: ProfileWeek, input: PlanInput, spare?: number): Options {
  const { profile } = week;
  const byId = new Map(input.catalogue.map((a) => [a.id, a]));
  const options: Option[] = [];

  for (const programme of input.programmes.filter((p) => p.profileId === profile.id)) {
    const count = week.done.filter((d) => d.programmeId === programme.id).length;
    const own = isOwnPlan(programme);
    const typical = own
      ? nextDay(programme, week, input)
      : programme.typicalSessions[count % programme.typicalSessions.length];
    if (count >= programme.daysPerWeek || !typical || validLength(typical.durationMin) === undefined) continue;
    const activity = byId.get(typical.activityTypeId);
    if (!activity) continue;
    options.push({
      activity,
      durationMin: typical.durationMin,
      equipment: typical.equipment,
      ...(typical.placeIds ? { placeIds: typical.placeIds } : {}),
      origin: 'programme',
      programme,
      ...(own ? { planDay: dayOf(typical, input) } : {}),
    });
  }

  // The person's own length wins; in auto mode (none set) activities they have logged keep their own length, the
  // rest share the open minutes, never longer than the longest free stretch of the week
  // (without any the length stays known: what is missing then is time).
  const fixed = sessionLength(profile);
  const longest = Math.max(0, ...freeStretches(week).map((f) => f.end - f.start));
  const auto = profile.preferredSessionMin === undefined ? autoLength(week, input.rules) : undefined;
  // Who is new to exercise grows from there in small steps (#288).
  const step = isStarting(profile) ? (startRule(input.rules)?.stepMinutes ?? 0) : 0;
  const own = (a: ActivityType) => {
    const min = ownLength(profile.id, a.id, input.logs, step > 0 ? GROW_LOGS : undefined);
    return min === undefined || auto === undefined || auto <= min ? min : Math.min(auto, min + step, longest || auto);
  };
  const lengthOf = (a: ActivityType) =>
    profile.preferredSessionMin !== undefined
      ? fixed
      : (own(a) ?? (auto !== undefined ? validLength(Math.min(auto, longest || auto)) : undefined) ?? fixed ?? spare);
  // With several goals (#210) a ride follows the open kilometres, and minutes end where their goal does.
  const mix = isMix(profile.goals);
  const open = mix ? unmetGoals(week) : [];
  const sized = (a: ActivityType): { durationMin: number; distanceKm?: number } | undefined => {
    const mine = open.filter((g) => goalCovers(g, a));
    const far = mine.find((g) => g.kind === 'distance');
    const usual = far && usualRound(profile.id, a.id, far, input.logs);
    if (far && usual) return nextRound(far.target - progress(far, week.done), usual, longest);
    const durationMin = lengthOf(a);
    if (durationMin === undefined) return undefined;
    if (mine.length === 0 || mine.some((g) => g.kind !== 'minutes')) return { durationMin };
    const left = Math.max(...mine.map((g) => g.target - progress(g, week.done)));
    return { durationMin: Math.min(durationMin, Math.max(SHORT_VARIANT_MIN, left)) };
  };
  const hobbies = [...profile.hobbies].sort().flatMap((id) => byId.get(id) ?? []);
  const weekIds = [...profile.hobbies, ...week.done.flatMap((d) => (d.activity ? [d.activity.id] : []))];
  // "Simple" (#210) and by hand (#358): what the person chose and nothing on top, except where none of it can meet a goal of theirs, the
  // one in front included (#320).
  const chosen = [
    ...hobbies,
    ...input.programmes
      .filter((p) => p.profileId === profile.id)
      .flatMap((p) => p.typicalSessions.flatMap((x) => byId.get(x.activityTypeId) ?? [])),
  ];
  const unserved = profile.goals.filter((g) => !chosen.some((a) => goalCovers(g, a)));
  // Riding a horse or a sport without a place never gets planned, so it can't be what brings the endurance.
  const plannable = (a: ActivityType) =>
    a.suggest !== 'never' && [undefined, ...input.places].some((place) => placeFits(a, place));
  const lacks = openAim({ week, catalogue: input.catalogue, rules: input.rules }).filter(
    (p) => !hobbies.some((h) => plannable(h) && servesPart(p, h, input.rules)),
  );
  const welcome = (a: ActivityType) =>
    (profile.style !== 'simple' && profile.style !== 'personal') ||
    unserved.some((g) => goalCovers(g, a)) ||
    lacks.some((p) => servesPart(p, a, input.rules));
  const complements = openComplements(weekIds, input.catalogue, input.rules)
    .flatMap((o) => o.candidates)
    .filter(welcome)
    .sort((a, b) => a.id.localeCompare(b.id));
  // Endurance for the goal in front (#320), when nothing they picked brings any: a brisk walk needs nothing but shoes.
  const walk = input.catalogue.filter(
    (a) => a.id === 'brisk-walking' && lacks.some((p) => p.id === 'endurance') && !hobbies.some((h) => isSeated(h.id)),
  );
  // The open step of the person's path (#107): activities that match it, like complement options. With a wheelchair
  // sport only their own ones (#398).
  const sits = hobbies.some((h) => isSeated(h.id));
  const focus = openFocus(week, input);
  const pathActivities = focus
    ? input.catalogue
        .filter((a) => matchesFocus(focus, a) && (!sits || hobbies.includes(a)))
        .sort((a, b) => a.id.localeCompare(b.id))
    : [];
  // A goal for a kind of sport without a hobby in it takes what Weekbeat suggests by itself anyway.
  const asked = open
    .filter((g) => !hobbies.some((h) => goalCovers(g, h)))
    .flatMap((g) => input.catalogue.filter((a) => a.suggest === undefined && goalCovers(g, a)))
    .sort((a, b) => a.id.localeCompare(b.id));
  const extra: [ActivityType, Option['origin']][] = [
    ...hobbies.map((a) => [a, 'hobby'] as [ActivityType, Option['origin']]),
    ...asked.map((a) => [a, 'hobby'] as [ActivityType, Option['origin']]),
    ...[...complements, ...walk].map((a) => [a, 'complement'] as [ActivityType, Option['origin']]),
    ...pathActivities.map((a) => [a, 'path'] as [ActivityType, Option['origin']]),
  ];
  let missingLength = false;
  for (const [activity, origin] of extra) {
    if (options.some((o) => o.activity.id === activity.id && o.origin !== 'programme')) continue;
    const size = sized(activity);
    if (size === undefined) {
      missingLength = true;
      continue;
    }
    options.push({ activity, ...size, equipment: [], origin });
  }
  const strengthNeed =
    openComplements(weekIds, input.catalogue, input.rules).some((o) =>
      o.candidates.some((a) => a.category === 'strength'),
    ) ||
    pathActivities.some((a) => a.category === 'strength') ||
    open.some((g) => g.categories?.includes('strength')) ||
    lacks.some((p) => p.id === 'strength');
  const workout = workoutOption(week, input, strengthNeed);
  const wanted = (a: ActivityType) =>
    welcome(a) || [...hobbies, ...pathActivities, ...asked].some((x) => x.id === a.id);
  if (workout && wanted(workout.activity)) {
    const size = sized(workout.activity);
    if (size === undefined) missingLength = true;
    else {
      // The workout is a concrete session of that activity: it replaces the generic hobby or complement option. One
      // with gear at home does not: lifting at the gym stays on offer.
      const generic = workout.atHome
        ? -1
        : options.findIndex((o) => o.activity.id === workout.activity.id && o.origin !== 'programme');
      if (generic >= 0) options.splice(generic, 1);
      options.push({ ...workout, durationMin: size.durationMin });
    }
  }
  // Some activities are only proposed to people who like them, and some never: the person enters those.
  const allowed = ({ origin, activity }: Option) =>
    activity.suggest === undefined ||
    (activity.suggest === 'liked' && profile.hobbies.includes(activity.id)) ||
    origin === 'programme';
  // What rests right now is not suggested from anywhere (their own programme stays theirs).
  const resting = restingIds(profile);
  return {
    options: options.filter((o) => allowed(o) && (o.origin === 'programme' || !resting.has(o.activity.id))),
    missingLength,
  };
}

/** Activities the person set to "not right now". */
export function restingIds(profile: Profile): ReadonlySet<string> {
  return new Set((profile.activityMix ?? []).filter((m) => m.amount === 'off').map((m) => m.activityTypeId));
}

/** Days of the week that trained strength (WHO: muscle strengthening on 2 or more days). */
export function strengthDays(week: ProfileWeek, rules: readonly KnowledgeRule[]): number {
  return daysWith(week, (a) => strengthens(a, rules));
}

/**
 * Days with strength training itself. The WHO asks for all major muscle groups, so climbing or yoga does not keep a
 * full-body workout from being offered.
 */
const trainingDays = (week: ProfileWeek): number => daysWith(week, (a) => a.category === 'strength');

const daysWith = (week: ProfileWeek, fits: (a: ActivityType) => boolean): number =>
  new Set(week.done.filter((d) => d.activity && fits(d.activity)).map((d) => dayIndexOf(d.start))).size;

/**
 * Muscle groups as far as workouts are compared: the obliques count as the abs. Both are the abdomen, and a workout
 * with one trunk exercise more must not displace the full-body one on the second strength day (#105).
 */
const regions = (groups: readonly string[]) => new Set(groups.map((g) => (g === 'obliques' ? 'abs' : g)));

/**
 * A built-in workout (issue #64), when the week still lacks the WHO strength days or a complement rule asks for
 * strength (e.g. next to MTB). Each muscle group wants the WHO strength days (all major groups on 2 days), or one day
 * when only a complement asks. Of the templates, the one whose groups miss the most days per group, then in total,
 * then template order; none when its groups miss nothing. Between equals per group, one with the household's own gear
 * comes first, then one with more exercises for the goal; templates with gear it does not have are left to the person.
 */
export function workoutOption(
  week: ProfileWeek,
  input: PlanInput,
  strengthNeed: boolean,
): Omit<Option, 'durationMin'> | undefined {
  const exercises = input.exercises ?? [];
  // They are made for standing; a sport of their own stays as it is (#398).
  if (exercises.length === 0 || week.profile.hobbies.some(isSeated)) return undefined;
  const min = adultWeeklyTarget(input.rules)?.strengthDaysMin;
  if (!strengthNeed && !(min !== undefined && trainingDays(week) < min)) return undefined;
  // Days each group was worked this week; a group wants `min` days (WHO), or one when only a complement asks.
  // A strength goal of its own (#210) may ask for more days than that.
  const asked = isMix(week.profile.goals)
    ? week.profile.goals.filter((g) => g.kind === 'sessions' && g.categories?.includes('strength')).map((g) => g.target)
    : [];
  const want = Math.max(min ?? 1, ...asked);
  const days = new Map<string, number>();
  for (const d of week.done) for (const g of regions(d.worked ?? [])) days.set(g, (days.get(g) ?? 0) + 1);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const focus = journeyFocusOf(week.profile, input);
  const step = focus && byId.get(focus.exerciseId);
  const owned = input.gear ?? [];
  const resting = restingIds(week.profile);
  // Exercises take turns (#230): with this run's workouts first, then the saved ones.
  const recent = [
    ...week.done.flatMap((d) => (d.exerciseIds ? [d.exerciseIds] : [])).reverse(),
    ...recentWorkouts(input.anchors, week.profile.id),
  ];
  const putOff = input.putOff?.find((p) => p.profileId === week.profile.id)?.exerciseIds;
  const goal = input.goalFocus?.find((f) => f.profileId === week.profile.id)?.muscles ?? [];
  let best:
    { option: Omit<Option, 'durationMin'>; perGroup: number; total: number; own: number; aim: number } | undefined;
  for (const template of WORKOUT_TEMPLATES) {
    const own = Number(template.gear !== undefined && owned.includes(template.gear));
    if ((template.byChoice && !own) || resting.has(template.activityTypeId)) continue;
    const activity = input.catalogue.find((a) => a.id === template.activityTypeId);
    const plain = buildWorkout(template, exercises, input.rules, recent, {
      history: { putOff },
      level: week.profile.level,
      goal,
    });
    // Starts with the open step of the person's journey where it fits (#177).
    const built = step ? startWorkoutWith(plain, template, step, exercises, input.rules, owned) : plain;
    if (!activity || built.exerciseIds.length === 0) continue;
    const groups = [...new Set(built.exerciseIds.flatMap((id) => byId.get(id)?.primary ?? []))];
    const compared = [...regions(groups)];
    const total = compared.reduce((sum, g) => sum + Math.max(0, want - (days.get(g) ?? 0)), 0);
    const perGroup = total / compared.length;
    const aim = goalCount(
      built.exerciseIds.flatMap((id) => byId.get(id) ?? []),
      goal,
    );
    if (best && (perGroup - best.perGroup || own - best.own || aim - best.aim || total - best.total) <= 0) continue;
    best = {
      aim,
      perGroup,
      total,
      own,
      option: {
        activity,
        equipment: [],
        ...(gearOf(built.exerciseIds, exercises).length > 0 ? { atHome: true as const } : {}),
        origin: 'workout',
        workout: {
          templateId: template.id,
          exerciseIds: built.exerciseIds,
          template,
          worked: groups,
          ...(aim > 0 ? { forGoal: aim } : {}),
          ...(focus && built.exerciseIds[0] === focus.exerciseId ? { step: focus } : {}),
        },
      },
    };
  }
  return best && best.total > 0 ? best.option : undefined;
}

/** Sports that need a bike, water, a wall, snow or gear of their own, so nobody has them along (a product choice). */
const STAYS_BEHIND = {
  categories: new Set<string>(['cycling', 'swimming', 'climbing', 'snow', 'ball', 'other']),
  ids: new Set(['kettlebell', 'inline-skating', 'roller-skating', 'nordic-walking']),
};

/** Whether an activity works on a day away, with nothing but the person's clothes and shoes. */
export const comesAlong = (a: ActivityType): boolean =>
  placeFits(a, undefined) && !STAYS_BEHIND.categories.has(a.category) && !STAYS_BEHIND.ids.has(a.id);

function startsIn(free: Stretch, place: Place | undefined): number[] {
  const travel = travelTo(place, free.workBreak);
  const earliest = free.start + travel;
  if (!place?.openingHours) return [earliest];
  const base = dayIndexOf(free.start) * DAY_MIN;
  return place.openingHours
    .filter((h) => h.day === dayIndexOf(free.start) + 1)
    .map((h) => Math.max(earliest, base + hhmmToMin(h.from)))
    .sort((a, b) => a - b);
}

/**
 * Length in a work break: what the break leaves after the way there and back, down to the planner's short variant.
 * Undefined when it doesn't fit; a programme's sessions are never cut.
 */
function breakLength(option: Option, place: Place | undefined, f: Stretch): number | undefined {
  if (!fitsWorkBreak(option.activity, place)) return undefined;
  const room = f.end - f.start - 2 * travelTo(place, true);
  if (room >= option.durationMin) return option.durationMin;
  return option.origin !== 'programme' && room >= SHORT_VARIANT_MIN ? room : undefined;
}

/**
 * Candidates: every option at every fitting place (or nowhere in particular, for activities that need no
 * place), at the earliest start in each free stretch of the person's windows. Hard constraints check them next.
 */
export function candidatesFor(
  week: ProfileWeek,
  options: readonly Option[],
  places: readonly Place[],
  shared: readonly SharedSession[] = [],
  light?: { weekStart: string; daylight?: readonly Daylight[] },
): Candidate[] {
  const free = freeStretches(week);
  const others = shared.filter((s) => s.profileId !== week.profile.id);
  const out: Candidate[] = [];
  for (const option of options) {
    const allowed = option.placeIds;
    const at: (Place | undefined)[] = places.filter(
      (p) =>
        (option.atHome ? p.kind === 'home' : placeFits(option.activity, p)) && (!allowed || allowed.includes(p.id)),
    );
    if (!allowed && option.equipment.length === 0 && (option.atHome || placeFits(option.activity, undefined)))
      at.push(undefined);
    for (const place of at) {
      const joinable = others.filter((s) => s.activityId === option.activity.id && s.placeId === place?.id);
      for (const f of free) {
        const away = week.away.has(dayIndexOf(f.start));
        if (away && (place || option.atHome || !comesAlong(option.activity))) continue;
        // The gear stays at home.
        if (option.atHome && f.workBreak) continue;
        const durationMin = f.workBreak ? breakLength(option, place, f) : option.durationMin;
        if (durationMin === undefined) continue;
        // A ride in the morning can also start at sunrise.
        const sunrise =
          light && needsDaylight(option.activity, place, week.profile)
            ? lightHours(light.weekStart, dayIndexOf(f.start), light.daylight)?.start
            : undefined;
        const bright = sunrise !== undefined ? [sunrise].filter((s) => s > f.start && s < f.end) : [];
        // Also try the start of a household member's same session, so the two can train together.
        const joins = (away ? [] : joinable).map((s) => s.start).filter((s) => s >= f.start && s < f.end);
        for (const start of [...new Set([...startsIn(f, place), ...joins, ...bright])].sort((a, b) => a - b)) {
          const together = (away ? [] : joinable).filter((s) => s.start === start).map((s) => s.profileId);
          out.push({
            profileId: week.profile.id,
            activity: option.activity,
            place,
            programme: option.programme,
            origin: option.origin,
            ...(option.workout ? { workout: option.workout } : {}),
            ...(option.planDay ? { planDay: option.planDay } : {}),
            equipment: option.equipment,
            ...(option.atHome ? { atHome: true as const } : {}),
            start,
            durationMin,
            ...kmAt(option, durationMin),
            ...(option.effort ? { effort: option.effort } : {}),
            ...(f.workBreak ? { workBreak: f.workBreak } : {}),
            ...(together.length > 0 ? { withProfileIds: [...new Set(together)].sort() } : {}),
          });
        }
      }
    }
  }
  return out;
}
