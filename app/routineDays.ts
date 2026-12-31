import {
  activeEnrollment,
  isPaused,
  pathById,
  pathProgress,
  toIsoDate,
  weekOf,
  type ActivityType,
  type Id,
  type IsoDate,
  type LoggedActivity,
  type Path,
  type PathEnrollment,
  type PathStepGoal,
  type PlanInput,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { routineRecord, sportRecord, type CrateRecord } from './crate.ts';
import { sameFamily } from './families.ts';
import { loadPlanInput } from './planInput.ts';
import { pathInputFor, type PathWorld } from './practiceData.ts';
import { findTime, type SportDay } from './sportDays.ts';
import { seated } from './surpriseJourney.ts';
import { SPREAD, nextDays } from './whenDays.ts';

/** What anybody can start with, before what needs a course or gear (a pick of ours). */
const EASY: readonly Id[] = ['stretching', 'bodyweight-moderate', 'brisk-walking', 'yoga'];

/** Whether a session counts for a step of a routine. */
const counts = (goal: PathStepGoal, a: ActivityType | undefined): boolean => {
  if (!a || (goal.kind !== 'days' && goal.kind !== 'minutes')) return false;
  const ids = goal.kind === 'days' ? goal.activityIds : undefined;
  return !!goal.categories?.includes(a.category) || !!ids?.includes(a.id) || (!goal.categories && !ids);
};
const activityOf = (id: Id) => activityCatalogue.find((a) => a.id === id);

/** What a step can be done with, the person's own sports first; nothing for steps that are no sessions. */
export function activitiesFor(goal: PathStepGoal, profile: Pick<Profile, 'hobbies' | 'activityMix'>): ActivityType[] {
  const off = new Set(profile.activityMix?.flatMap((m) => (m.amount === 'off' ? [m.activityTypeId] : [])));
  const own = (a: ActivityType) => profile.hobbies.includes(a.id);
  const sits = profile.hobbies.some(seated);
  const rank = (a: ActivityType) => (own(a) ? 0 : EASY.includes(a.id) ? 1 : 2);
  return activityCatalogue
    .filter((a) => counts(goal, a) && !off.has(a.id) && a.suggest !== 'never')
    .filter((a) => own(a) || (EASY.includes(a.id) && !sits) || (!goalIsOpen(goal) && a.suggest !== 'liked' && !sits))
    .sort((a, b) => rank(a) - rank(b) || EASY.indexOf(a.id) - EASY.indexOf(b.id));
}
/** Any movement counts: then only their own sports or what is easy. */
const goalIsOpen = (goal: PathStepGoal) => goal.kind === 'minutes' && !goal.categories;

/**
 * The days the calendar suggests for a step of a routine (#345): as many as the step asks for in the next seven days,
 * free days first. The first one is what the person asked for; more only while their weekly goal has room.
 */
export async function suggestRoutineDays(
  profile: Profile,
  goal: PathStepGoal,
  { planned, logs }: { planned: readonly PlannedSession[]; logs: readonly LoggedActivity[] },
  today: IsoDate,
  now: string,
): Promise<SportDay[]> {
  const days = nextDays(today);
  const there = [
    ...planned.filter((s) => s.status === 'accepted' || s.status === 'done'),
    ...logs.filter((l) => !l.micro && !l.mergedIntoId),
  ].filter((s) => s.profileId === profile.id && days.includes(s.start.slice(0, 10)));
  const has = new Set(there.filter((s) => counts(goal, activityOf(s.activityTypeId))).map((s) => s.start.slice(0, 10)));
  const wanted = (goal.kind === 'days' ? goal.days : 1) - has.size;
  let activities = activitiesFor(goal, profile);
  if (wanted <= 0 || activities.length === 0) return [];
  const taken = new Set(there.map((s) => s.start.slice(0, 10)));
  // Spread out as long as there is room, like the breaks.
  const able = SPREAD.map((i) => days[i]!).filter(
    (d) => !has.has(d) && !profile.restDays?.includes(d) && !isPaused(profile, d),
  );
  const inputs = new Map<IsoDate, PlanInput>();
  const found: SportDay[] = [];
  for (const on of [...able.filter((d) => !taken.has(d)), ...able.filter((d) => taken.has(d))]) {
    if (found.length >= wanted) break;
    const monday = toIsoDate(weekOf(new Date(`${on}T12:00`))[0]!);
    const input = inputs.get(monday) ?? (await loadPlanInput(monday, now));
    inputs.set(monday, input);
    // What is suggested already counts as planned, so the days fit together.
    const week = { ...input, anchors: [...input.anchors, ...found.map((f) => f.offer!.session)] };
    for (const a of activities) {
      const day = findTime(week, profile, a.id, on, now);
      if (!day.offer || day.offer.moves || (day.goalMet && found.length > 0)) continue;
      found.push({ ...day, offer: { ...day.offer, session: { ...day.offer.session, status: 'accepted' } } });
      // One record, one kind of session.
      activities = [a];
      break;
    }
  }
  return found.sort((a, b) => a.on.localeCompare(b.on));
}

/** The long routine that runs, with its open step. */
export interface Running {
  enrollment: PathEnrollment;
  path: Path;
  goal?: PathStepGoal;
}

export function runningRoutine(world: PathWorld, profile: Profile, today: IsoDate): Running | undefined {
  const enrollment = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind);
  const path = enrollment && pathById(enrollment.pathId);
  if (!enrollment || !path) return undefined;
  const { current } = pathProgress(pathInputFor(world, profile, enrollment, path, today));
  const goal = current === undefined ? undefined : path.steps[current]?.goal;
  return { enrollment, path, ...(goal ? { goal } : {}) };
}

/** Whether a session belongs to the routine that runs: since it started, and of the kind its open step asks for. */
export function ofRoutine(running: Running | undefined, s: { activityTypeId: Id; start: string }): boolean {
  if (!running?.goal || goalIsOpen(running.goal) || s.start.slice(0, 10) < running.enrollment.startedOn) return false;
  return counts(running.goal, activityOf(s.activityTypeId));
}

/** A routine without a single session since it started: nobody would find it in the week (#345). */
export function routineWaits(world: PathWorld, profile: Profile, running: Running): boolean {
  const { goal, enrollment } = running;
  if (!goal || activitiesFor(goal, profile).length === 0) return false;
  return ![...world.planned.filter((s) => s.status !== 'moved' && s.status !== 'skipped'), ...world.logs].some(
    (s) =>
      s.profileId === profile.id &&
      s.start.slice(0, 10) >= enrollment.startedOn &&
      counts(goal, activityOf(s.activityTypeId)),
  );
}

/** What a session looks like: the routine it belongs to, unless it is one of the person's own sports. */
export function coverOfSession(
  running: Running | undefined,
  profile: Pick<Profile, 'hobbies'>,
  s: { activityTypeId: Id; start: string },
): CrateRecord | undefined {
  const activity = activityOf(s.activityTypeId);
  if (!activity) return undefined;
  return ofRoutine(running, s) && !profile.hobbies.some((h) => sameFamily(h, activity.id))
    ? routineRecord(running!.path)
    : sportRecord(activity);
}
