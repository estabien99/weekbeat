import {
  WORKOUT_TEMPLATES,
  buildWorkout,
  recentWorkouts,
  roundsOf,
  seedOf,
  timeNow,
  workoutOf,
  type Exercise,
  type I18nText,
  type Id,
  type NowOffer,
  type PlanInput,
  type Profile,
  type WorkoutTemplate,
} from '../core/index.ts';
import { roomForHard } from './comingBack.ts';
import { goalFocus } from './goalFocus.ts';
import { gearAt } from './gearAt.ts';
import { historyFor } from './workoutHistory.ts';

/** A workout that is ready to start in the minutes somebody has right now (#357). */
export interface ReadyWorkout {
  offer: NowOffer;
  name: I18nText;
  exercises: Exercise[];
}

/** From here on the whole body fits; with less it is the short workout or one against the clock (a product choice). */
const WHOLE_BODY_MIN = 30;
/** With more time than this, the person's own sports say more than a workout does. */
const MOST_MIN = 45;

/** Workouts for so many minutes, the usual one first. */
function fitting(minutes: number, gear: readonly string[]): WorkoutTemplate[] {
  if (minutes > MOST_MIN) return [];
  const own = WORKOUT_TEMPLATES.filter((w) => w.gear && gear.includes(w.gear)).map((w) => w.id);
  const ids =
    minutes >= WHOLE_BODY_MIN
      ? [...own, 'no-equipment']
      : minutes < 15
        ? ['amrap', 'short-three']
        : ['short-three', 'emom', 'amrap'];
  return ids.flatMap((id) => WORKOUT_TEMPLATES.find((w) => w.id === id) ?? []);
}

/**
 * The workout for now: not the kind that was last, against the clock only where the week has room for something hard,
 * and only what the planner allows today (health, pauses, time away). Same day and minutes, same workout.
 */
export function readyWorkout(
  input: PlanInput,
  profile: Profile,
  now: string,
  minutes: number,
): ReadyWorkout | undefined {
  const { anchors, logs, exercises = [], rules, catalogue } = input;
  const today = now.slice(0, 10);
  const mine = <T extends { profileId: Id }>(list: readonly T[]) => list.filter((x) => x.profileId === profile.id);
  const hard = roomForHard({ profile, logs: mine(logs), sessions: mine(anchors), catalogue, rules, today });
  const gear = gearAt({ start: now }, input.gear, input.places, profile);
  const last = mine(anchors)
    .filter((s) => s.workout && s.start < now && (s.status === 'done' || s.status === 'accepted'))
    .sort((a, b) => b.start.localeCompare(a.start))[0]?.workout?.templateId;
  const kinds = fitting(minutes, gear).filter((w) => hard || !w.rounds);
  const inTurn = [...kinds].sort((a, b) => Number(a.id === last) - Number(b.id === last));
  const putOff = input.putOff?.find((p) => p.profileId === profile.id)?.exerciseIds ?? new Set<Id>();
  const history = historyFor({ profileId: profile.id, start: now }, { sessions: anchors, logs, putOff }, exercises);
  for (const template of inTurn) {
    const lengths = roundsOf(template, rules)?.lengths;
    const length = lengths ? Math.max(...lengths.filter((l) => l <= minutes)) : minutes;
    if (length <= 0) continue;
    const { activityTypeId } = template;
    const [offer] = timeNow(input, { profileId: profile.id, now, minutes: length, activityTypeId }).offers;
    // A workout is done where the person is, never at a studio.
    if (!offer || offer.session.placeId || offer.session.durationMin < (lengths ? length : 10)) continue;
    const built = buildWorkout(template, exercises, rules, recentWorkouts(anchors, profile.id), {
      seed: seedOf(`${today} ${minutes} ${template.id} ${mine(anchors).filter((s) => s.workout).length}`),
      level: profile.level,
      owned: gear,
      history: history(template),
      goal: goalFocus(profile),
    });
    if (built.exerciseIds.length === 0) continue;
    return {
      offer: { ...offer, session: { ...offer.session, workout: workoutOf(built) } },
      name: template.name,
      exercises: built.exerciseIds.flatMap((id) => exercises.find((e) => e.id === id) ?? []),
    };
  }
  return undefined;
}
