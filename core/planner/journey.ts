import { adultWeeklyTarget, doseFor } from '../knowledge.ts';
import { isPaused } from '../model/health.ts';
import { inPool } from '../model/exercises.ts';
import { blockActive, blockEnd } from '../model/practice.ts';
import type { Id, IsoDate, PlannedSession, PracticeBlock, PracticeSet, Profile } from '../model/types.ts';
import { isoWeekday } from '../week.ts';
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

/** Days with a set of an exercise, inside an Übungsblock or not (a block's sets name the block, not the exercise). */
export function practisedDays(
  exerciseId: Id,
  sets: readonly PracticeSet[],
  blocks: readonly PracticeBlock[],
): IsoDate[] {
  const own = new Set(blocks.filter((b) => b.exerciseId === exerciseId).map((b) => b.id));
  const has = (s: PracticeSet) => s.exerciseId === exerciseId || (s.blockId !== undefined && own.has(s.blockId));
  return [...new Set(sets.filter(has).map((s) => s.at.slice(0, 10)))].sort();
}

/** Practice days a running Übungsblock of the exercise still has, from `today` on. */
export function blockDaysAhead(exerciseId: Id, blocks: readonly PracticeBlock[], today: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (const b of blocks) {
    if (b.exerciseId !== exerciseId || !blockActive(b, today)) continue;
    const end = blockEnd(b);
    for (let i = 0, d = today; d <= end; d = dateOfDay(today, ++i)) {
      if (b.weekdays.includes(isoWeekday(new Date(`${d}T12:00`)))) out.push(d);
    }
  }
  return out;
}

/** Days of the week (from `weekStart`) that have the step: a set, a snack, a block's day or a workout with it. */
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
  return [
    ...focus.practisedOn,
    ...focus.snacksOn,
    ...(focus.blockOn ?? []),
    ...workouts.map((s) => s.start.slice(0, 10)),
  ];
}

const dayNumber = (d: IsoDate) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Days for a short set of the step, until the week has as many as the WHO's strength days (steps with a strength
 * dose) or `START_DAYS`. Never on a rest day or in a pause, and always with a day in between: the earliest that fits.
 */
export function suggestSnacks(
  profile: Profile,
  input: Pick<PlanInput, 'journeyFocus' | 'exercises' | 'rules' | 'weekStart' | 'notBefore'>,
  sessions: readonly PlannedSession[],
): SnackProposal[] {
  const focus = journeyFocusOf(profile, input);
  const exercise = focus && input.exercises?.find((e) => e.id === focus.exerciseId);
  if (!focus || !exercise || inPool(exercise)) return [];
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
