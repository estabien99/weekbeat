import { adultWeeklyTarget, doseFor } from '../knowledge.ts';
import { isPaused } from '../model/health.ts';
import type { IsoDate, PlannedSession, Profile } from '../model/types.ts';
import { dateOfDay } from './time.ts';
import type { JourneyFocus, PlanInput, SnackProposal } from './types.ts';

/**
 * Journeys in the week (#177). The planner only sees the open step as plain data (`PlanInput.journeyFocus`); the app
 * derives it from the person's runs, sets and tests.
 */
export const journeyFocusOf = (profile: Profile, input: Pick<PlanInput, 'journeyFocus'>): JourneyFocus | undefined =>
  input.journeyFocus?.find((f) => f.profileId === profile.id);

/** Days to start with for steps without a weekly rule (mobility, balance): a suggestion to change, not a norm. */
const START_DAYS = 2;

/** Days of the week (from `weekStart`) that already have the step: a set, a snack or a workout with it. */
export function journeyDays(focus: JourneyFocus, weekStart: IsoDate, sessions: readonly PlannedSession[]): IsoDate[] {
  const week = Array.from({ length: 7 }, (_, d) => dateOfDay(weekStart, d));
  const has = new Set(allDays(focus, sessions));
  return week.filter((d) => has.has(d));
}

function allDays(focus: JourneyFocus, sessions: readonly PlannedSession[]): IsoDate[] {
  const workouts = sessions.filter(
    (s) =>
      s.profileId === focus.profileId &&
      ['proposed', 'accepted', 'done'].includes(s.status) &&
      s.workout?.exerciseIds.includes(focus.exerciseId),
  );
  return [...focus.practisedOn, ...focus.snacksOn, ...workouts.map((s) => s.start.slice(0, 10))];
}

const dayNumber = (d: IsoDate) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Days for a short set of the step, until the week has as many as the WHO's strength days (steps with a strength
 * dose) or `START_DAYS`. Never on a rest day or in a pause, and always with a day in between: the earliest that fits.
 */
export function suggestSnacks(
  profile: Profile,
  input: PlanInput,
  sessions: readonly PlannedSession[],
): SnackProposal[] {
  const focus = journeyFocusOf(profile, input);
  const exercise = focus && input.exercises?.find((e) => e.id === focus.exerciseId);
  if (!focus || !exercise) return [];
  const strength = doseFor(exercise.category, input.rules) !== undefined;
  const wanted = (strength ? adultWeeklyTarget(input.rules)?.strengthDaysMin : undefined) ?? START_DAYS;
  const from = input.notBefore?.slice(0, 10) ?? input.weekStart;
  const taken = allDays(focus, sessions);
  let open = wanted - journeyDays(focus, input.weekStart, sessions).length;
  const out: SnackProposal[] = [];
  for (let d = 0; d < 7 && open > 0; d++) {
    const on = dateOfDay(input.weekStart, d);
    if (on < from || profile.restDays?.includes(on) || isPaused(profile, on)) continue;
    if (taken.some((t) => Math.abs(dayNumber(t) - dayNumber(on)) < 2)) continue;
    taken.push(on);
    open--;
    out.push({
      id: `snack:${profile.id}:${on}:${exercise.id}`,
      profileId: profile.id,
      journeyId: focus.journeyId,
      exerciseId: exercise.id,
      on,
    });
  }
  return out;
}
