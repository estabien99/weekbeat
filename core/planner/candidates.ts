import { adultWeeklyTarget, openComplements } from '../knowledge.ts';
import { WORKOUT_TEMPLATES, buildWorkout } from '../workouts/index.ts';
import type { ActivityType, KnowledgeRule, LoggedActivity, Place, Profile, Programme } from '../model/types.ts';
import { placeFits } from './constraints.ts';
import { matchesFocus, openFocus } from './path.ts';
import { progress } from './score.ts';
import { DAY_MIN, type Interval, dayIndexOf, hhmmToMin, subtract } from './time.ts';
import type { Candidate, PlanInput, SharedSession } from './types.ts';
import { type ProfileWeek, occupied } from './week.ts';

/** Step 1, collect inputs: what the person could do this week, and where and when it would fit. */

export interface Option {
  activity: ActivityType;
  durationMin: number;
  equipment: string[];
  /** Only at these places (programme sessions the person tied to places). */
  placeIds?: string[];
  origin: Candidate['origin'];
  programme?: Programme;
  workout?: Candidate['workout'];
}

/**
 * Session length for activities no programme sets: the person's own setting, else minutes goal ÷ sessions
 * goal when the profile has both. Undefined when neither exists (the planner then asks instead of guessing).
 */
export function sessionLength(profile: Profile): number | undefined {
  if (profile.preferredSessionMin !== undefined) return validLength(profile.preferredSessionMin);
  const minutes = profile.goals.find((g) => g.kind === 'minutes');
  const sessions = profile.goals.find((g) => g.kind === 'sessions');
  if (minutes && sessions && sessions.target > 0) return validLength(Math.round(minutes.target / sessions.target));
  return undefined;
}

/** Lengths below one minute count as unknown, so the planner asks instead of planning empty sessions. */
function validLength(n: number): number | undefined {
  return Number.isFinite(n) && n >= 1 ? n : undefined;
}

/** The weekly minutes auto length aims for: the person's own minutes goal (all activities), else the WHO minimum. */
function minutesTarget(profile: Profile, rules: readonly KnowledgeRule[]): number | undefined {
  const own = profile.goals.find((g) => g.kind === 'minutes' && !g.categories);
  return own ? own.target : adultWeeklyTarget(rules)?.moderateMinutes?.min;
}

/**
 * Auto length (issue #64), when the person set no length of their own: the minutes still open this week ÷ the
 * sessions still open toward their sessions goal, so a long MTB ride makes the other sessions shorter. Once the
 * minutes are reached, the whole target ÷ sessions goal. Undefined without a sessions goal or when it is reached.
 */
export function autoLength(week: ProfileWeek, rules: readonly KnowledgeRule[]): number | undefined {
  const sessions = week.profile.goals.find((g) => g.kind === 'sessions' && !g.categories);
  const target = minutesTarget(week.profile, rules);
  if (!sessions || target === undefined || sessions.target <= 0) return undefined;
  const openSessions = sessions.target - progress(sessions, week.done);
  if (openSessions <= 0) return undefined;
  const openMinutes = target - week.done.reduce((sum, d) => sum + d.durationMin, 0);
  return validLength(Math.round(openMinutes > 0 ? openMinutes / openSessions : target / sessions.target));
}

/** The person's own usual length for an activity: the median of their logs of it (undefined without logs). */
export function ownLength(profileId: string, activityId: string, logs: readonly LoggedActivity[]): number | undefined {
  const mins = logs
    .filter((l) => l.profileId === profileId && l.activityTypeId === activityId && !l.mergedIntoId)
    .map((l) => l.durationMin)
    .filter((m) => validLength(m) !== undefined)
    .sort((a, b) => a - b);
  if (mins.length === 0) return undefined;
  const mid = Math.floor(mins.length / 2);
  return mins.length % 2 ? mins[mid] : Math.round((mins[mid - 1]! + mins[mid]!) / 2);
}

/** Free stretches of the person's windows: busy blocks and this week's sessions (travel included) taken out. */
export function freeStretches(week: ProfileWeek): Interval[] {
  const blocked = [...week.busy, ...week.done.map(occupied)];
  return week.windows.flatMap((w) => subtract(w, blocked));
}

export interface Options {
  options: Option[];
  /** Hobbies or complements were left out because no session length is known. */
  missingLength: boolean;
}

export function optionsFor(week: ProfileWeek, input: PlanInput): Options {
  const { profile } = week;
  const byId = new Map(input.catalogue.map((a) => [a.id, a]));
  const options: Option[] = [];

  for (const programme of input.programmes.filter((p) => p.profileId === profile.id)) {
    const count = week.done.filter((d) => d.programmeId === programme.id).length;
    const typical = programme.typicalSessions[count % programme.typicalSessions.length];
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
    });
  }

  // The person's own length wins; in auto mode (none set) activities they have logged keep their own length, the
  // rest share the open minutes, never longer than the longest free stretch of the week.
  const fixed = sessionLength(profile);
  const longest = Math.max(0, ...freeStretches(week).map((f) => f.end - f.start));
  const auto = profile.preferredSessionMin === undefined ? autoLength(week, input.rules) : undefined;
  const lengthOf = (a: ActivityType) =>
    profile.preferredSessionMin !== undefined
      ? fixed
      : (ownLength(profile.id, a.id, input.logs) ??
        (auto !== undefined ? validLength(Math.min(auto, longest)) : undefined) ??
        fixed);
  const hobbies = [...profile.hobbies].sort().flatMap((id) => byId.get(id) ?? []);
  const weekIds = [...profile.hobbies, ...week.done.flatMap((d) => (d.activity ? [d.activity.id] : []))];
  const complements = openComplements(weekIds, input.catalogue, input.rules)
    .flatMap((o) => o.candidates)
    .sort((a, b) => a.id.localeCompare(b.id));
  // The open step of the person's path (#107): activities that match it, like complement options.
  const focus = openFocus(week, input);
  const pathActivities = focus
    ? input.catalogue.filter((a) => matchesFocus(focus, a)).sort((a, b) => a.id.localeCompare(b.id))
    : [];
  const extra: [ActivityType, Option['origin']][] = [
    ...hobbies.map((a) => [a, 'hobby'] as [ActivityType, Option['origin']]),
    ...complements.map((a) => [a, 'complement'] as [ActivityType, Option['origin']]),
    ...pathActivities.map((a) => [a, 'path'] as [ActivityType, Option['origin']]),
  ];
  let missingLength = false;
  for (const [activity, origin] of extra) {
    if (options.some((o) => o.activity.id === activity.id && o.origin !== 'programme')) continue;
    const durationMin = lengthOf(activity);
    if (durationMin === undefined) {
      missingLength = true;
      continue;
    }
    options.push({ activity, durationMin, equipment: [], origin });
  }
  const strengthNeed =
    openComplements(weekIds, input.catalogue, input.rules).some((o) =>
      o.candidates.some((a) => a.category === 'strength'),
    ) || pathActivities.some((a) => a.category === 'strength');
  const workout = workoutOption(week, input, strengthNeed);
  if (workout) {
    const durationMin = lengthOf(workout.activity);
    if (durationMin === undefined) missingLength = true;
    else {
      // The workout is a concrete session of that activity: it replaces the generic hobby or complement option.
      const generic = options.findIndex((o) => o.activity.id === workout.activity.id && o.origin !== 'programme');
      if (generic >= 0) options.splice(generic, 1);
      options.push({ ...workout, durationMin });
    }
  }
  return { options, missingLength };
}

/** Days of the week with a strength session (WHO: muscle strengthening on 2 or more days). */
export function strengthDays(week: ProfileWeek): number {
  return new Set(week.done.filter((d) => d.activity?.category === 'strength').map((d) => dayIndexOf(d.start))).size;
}

/**
 * A built-in workout (issue #64), when the week still lacks the WHO strength days or a complement rule asks for
 * strength (e.g. next to MTB). Each muscle group wants the WHO strength days (all major groups on 2 days), or one day
 * when only a complement asks. Of the templates, the one whose groups miss the most days per group, then in total,
 * then template order; none when its groups miss nothing.
 */
export function workoutOption(
  week: ProfileWeek,
  input: PlanInput,
  strengthNeed: boolean,
): Omit<Option, 'durationMin'> | undefined {
  const exercises = input.exercises ?? [];
  if (exercises.length === 0) return undefined;
  const min = adultWeeklyTarget(input.rules)?.strengthDaysMin;
  if (!strengthNeed && !(min !== undefined && strengthDays(week) < min)) return undefined;
  // Days each group was worked this week; a group wants `min` days (WHO), or one when only a complement asks.
  const want = min ?? 1;
  const days = new Map<string, number>();
  for (const d of week.done) for (const g of new Set(d.worked ?? [])) days.set(g, (days.get(g) ?? 0) + 1);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  let best: { option: Omit<Option, 'durationMin'>; perGroup: number; total: number } | undefined;
  for (const template of WORKOUT_TEMPLATES) {
    const activity = input.catalogue.find((a) => a.id === template.activityTypeId);
    const built = buildWorkout(template, exercises, input.rules);
    if (!activity || built.exerciseIds.length === 0) continue;
    const groups = [...new Set(built.exerciseIds.flatMap((id) => byId.get(id)?.primary ?? []))];
    const total = groups.reduce((sum, g) => sum + Math.max(0, want - (days.get(g) ?? 0)), 0);
    const perGroup = total / groups.length;
    if (best && (perGroup < best.perGroup || (perGroup === best.perGroup && total <= best.total))) continue;
    best = {
      perGroup,
      total,
      option: {
        activity,
        equipment: [],
        origin: 'workout',
        workout: { templateId: template.id, exerciseIds: built.exerciseIds, template, worked: groups },
      },
    };
  }
  return best && best.total > 0 ? best.option : undefined;
}

function startsIn(free: { start: number; end: number }, place: Place | undefined): number[] {
  const travel = place?.travelMin ?? 0;
  const earliest = free.start + travel;
  if (!place?.openingHours) return [earliest];
  const base = dayIndexOf(free.start) * DAY_MIN;
  return place.openingHours
    .filter((h) => h.day === dayIndexOf(free.start) + 1)
    .map((h) => Math.max(earliest, base + hhmmToMin(h.from)))
    .sort((a, b) => a - b);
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
): Candidate[] {
  const free = freeStretches(week);
  const others = shared.filter((s) => s.profileId !== week.profile.id);
  const out: Candidate[] = [];
  for (const option of options) {
    const allowed = option.placeIds;
    const at: (Place | undefined)[] = places.filter(
      (p) => placeFits(option.activity, p) && (!allowed || allowed.includes(p.id)),
    );
    if (!allowed && option.equipment.length === 0 && placeFits(option.activity, undefined)) at.push(undefined);
    for (const place of at) {
      const joinable = others.filter((s) => s.activityId === option.activity.id && s.placeId === place?.id);
      for (const f of free) {
        // Also try the start of a household member's same session, so the two can train together.
        const joins = joinable.map((s) => s.start).filter((s) => s >= f.start && s < f.end);
        for (const start of [...new Set([...startsIn(f, place), ...joins])].sort((a, b) => a - b)) {
          const together = joinable.filter((s) => s.start === start).map((s) => s.profileId);
          out.push({
            profileId: week.profile.id,
            activity: option.activity,
            place,
            programme: option.programme,
            origin: option.origin,
            ...(option.workout ? { workout: option.workout } : {}),
            equipment: option.equipment,
            start,
            durationMin: option.durationMin,
            ...(together.length > 0 ? { withProfileIds: [...new Set(together)].sort() } : {}),
          });
        }
      }
    }
  }
  return out;
}
