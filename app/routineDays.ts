import {
  activeEnrollment,
  isPaused,
  pathById,
  pathProgress,
  toIsoDate,
  weekOf,
  weeklyGoalOf,
  type ActivityType,
  type Id,
  type IsoDate,
  type LoggedActivity,
  type Path,
  type PathEnrollment,
  type PathKind,
  type PathStep,
  type PathProgress,
  type PathStepGoal,
  type PlanInput,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { routineRecord, sportRecord, type CrateRecord } from './crate.ts';
import { sameFamily } from './families.ts';
import { loadPlanInput } from './planInput.ts';
import { withWorkouts, workoutsOf, type PlanTurn } from './planTurn.ts';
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
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);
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
  const activities = activitiesFor(goal, profile);
  if (wanted <= 0 || activities.length === 0) return [];
  const taken = new Set(there.map((s) => s.start.slice(0, 10)));
  // Spread out as long as there is room, like the breaks.
  const able = SPREAD.map((i) => days[i]!).filter((d) => !has.has(d));
  return pickDays(profile, { able, taken, wanted, activityIds: activities.map((a) => a.id), now, strict: false });
}

/** Free days first, then those that have something else already; the first one with a time wins. */
async function pickDays(
  profile: Profile,
  p: {
    able: readonly IsoDate[];
    taken: ReadonlySet<IsoDate>;
    wanted: number;
    activityIds: readonly Id[];
    now: string;
    /** Never above the weekly goal, not even with the first one. */
    strict: boolean;
  },
): Promise<SportDay[]> {
  const { taken, wanted, now, strict } = p;
  const able = p.able.filter((d) => !profile.restDays?.includes(d) && !isPaused(profile, d));
  let { activityIds } = p;
  const inputs = new Map<IsoDate, PlanInput>();
  const found: SportDay[] = [];
  for (const on of [...able.filter((d) => !taken.has(d)), ...able.filter((d) => taken.has(d))]) {
    if (found.length >= wanted) break;
    const monday = mondayOf(on);
    const input = inputs.get(monday) ?? (await loadPlanInput(monday, now));
    inputs.set(monday, input);
    // What is suggested already counts as planned, so the days fit together.
    const week = { ...input, anchors: [...input.anchors, ...found.map((f) => f.offer!.session)] };
    for (const a of activityIds) {
      const day = findTime(week, profile, a, on, now);
      if (!day.offer || day.offer.moves || (day.goalMet && (strict || found.length > 0))) continue;
      found.push({ ...day, offer: { ...day.offer, session: { ...day.offer.session, status: 'accepted' } } });
      // One record, one kind of session.
      activityIds = [a];
      break;
    }
  }
  return found.sort((a, b) => a.on.localeCompare(b.on));
}

/** Which activity stands for a step of a plan while a time for it is looked for (#351): one that needs no gym. */
export const standsFor = (step: PathStep): Id | undefined => workoutsOf(step)[0]?.activityTypeId;

/**
 * The days for the open step of a plan (#351), each with its workout. The weeks of a plan are calendar weeks, so all of
 * its days go into this one or, when it has no room for all of them any more, into the next.
 */
export async function suggestPlanDays(
  profile: Profile,
  turn: PlanTurn,
  { planned, logs }: { planned: readonly PlannedSession[]; logs: readonly LoggedActivity[] },
  today: IsoDate,
  now: string,
  /** The person has just asked for it: one session then stands also above the weekly goal, like any other. */
  asked = false,
): Promise<SportDay[]> {
  const { step, from } = turn;
  const activityId = standsFor(step);
  if (step.goal.kind !== 'days' || !activityId) return [];
  const goal = step.goal;
  const days = nextDays(today);
  const there = [
    ...planned.filter((s) => s.status === 'accepted' || s.status === 'done'),
    ...logs.filter((l) => !l.micro && !l.mergedIntoId),
  ].filter((s) => s.profileId === profile.id);
  const taken = new Set(there.map((s) => s.start.slice(0, 10)));
  const has = new Set(
    there
      .filter((s) => s.start.slice(0, 10) >= from && counts(goal, activityOf(s.activityTypeId)))
      .map((s) => s.start.slice(0, 10)),
  );
  let best: SportDay[] = [];
  for (const monday of new Set(days.map(mondayOf))) {
    const inWeek = (d: IsoDate) => d >= from && mondayOf(d) === monday;
    const wanted = goal.days - [...has].filter(inWeek).length;
    if (wanted <= 0) continue;
    const able = SPREAD.map((i) => days[i]!).filter((d) => inWeek(d) && !has.has(d));
    const found = await pickDays(profile, { able, taken, wanted, activityIds: [activityId], now, strict: !asked });
    if (found.length > best.length) best = found;
    if (found.length >= wanted) break;
  }
  return best;
}

/** The workouts for the days of a plan, also for those the person picked. */
export async function planWorkouts(
  profile: Profile,
  turn: PlanTurn,
  days: readonly SportDay[],
  today: IsoDate,
  now: string,
): Promise<SportDay[]> {
  return withWorkouts(days, turn, profile, await loadPlanInput(mondayOf(today), now));
}

/** The first step of a plan that is about to be plugged in. */
export const planStart = (path: Path, today: IsoDate): PlanTurn | undefined =>
  path.kind === 'plan' ? { path, step: path.steps[0]!, from: today, since: today } : undefined;

/** The routine or plan that runs, with its open step. */
export interface Running {
  enrollment: PathEnrollment;
  path: Path;
  progress: PathProgress;
  goal?: PathStepGoal;
  /** Only for a plan (#351). */
  turn?: PlanTurn;
}

export function runningRoutine(
  world: PathWorld,
  profile: Profile,
  today: IsoDate,
  kind: PathKind = 'long',
): Running | undefined {
  const enrollment = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind, kind);
  const path = enrollment && pathById(enrollment.pathId);
  if (!enrollment || !path) return undefined;
  const progress = pathProgress(pathInputFor(world, profile, enrollment, path, today));
  const now = progress.steps[progress.current ?? -1];
  const { startedOn } = enrollment;
  return {
    enrollment,
    path,
    progress,
    ...(now ? { goal: weeklyGoalOf(now.step.goal) ?? now.step.goal } : {}),
    ...(now && kind === 'plan'
      ? { turn: { path, step: now.step, from: now.opensOn ?? startedOn, since: startedOn } }
      : {}),
  };
}

/** Everything that brings sessions into the week, the plan first: it says most exactly what a session is. */
export const runningAll = (world: PathWorld, profile: Profile, today: IsoDate): Running[] =>
  (['plan', 'long'] as const).flatMap((kind) => runningRoutine(world, profile, today, kind) ?? []);

/** Which of the ones that run a session belongs to. */
export const runningOf = (all: readonly Running[], s: { activityTypeId: Id; start: string }): Running | undefined =>
  all.find((r) => ofRoutine(r, s));

/** Whether a session belongs to the routine that runs: since it started, and of the kind its open step asks for. */
export function ofRoutine(running: Running | undefined, s: { activityTypeId: Id; start: string }): boolean {
  if (!running?.goal || goalIsOpen(running.goal) || s.start.slice(0, 10) < running.enrollment.startedOn) return false;
  return counts(running.goal, activityOf(s.activityTypeId));
}

/**
 * A plan asks again each week (#351): when nothing of it is coming and this week still lacks days, or on the last day
 * before the next week. In between it is quiet, so a week that is done stays done.
 */
function planWaits(world: PathWorld, profile: Profile, { step, from }: PlanTurn, today: IsoDate): boolean {
  if (step.goal.kind !== 'days') return false;
  const { goal } = step;
  const own = (s: { profileId: Id; activityTypeId: Id; start: string }) =>
    s.profileId === profile.id && s.start.slice(0, 10) >= from && counts(goal, activityOf(s.activityTypeId));
  if (world.planned.some((s) => s.status === 'accepted' && s.start.slice(0, 10) >= today && own(s))) return false;
  const tomorrow = nextDays(today)[1]!;
  if (from > today) return from <= tomorrow;
  const did = new Set(
    world.logs
      .filter((l) => !l.micro && own(l) && mondayOf(l.start.slice(0, 10)) === mondayOf(today))
      .map((l) => l.start.slice(0, 10)),
  );
  return did.size < goal.days || mondayOf(tomorrow) === tomorrow;
}

/** A routine without a single session since it started: nobody would find it in the week (#345). */
export function routineWaits(world: PathWorld, profile: Profile, running: Running, today: IsoDate): boolean {
  const { goal, enrollment, turn } = running;
  if (turn) return planWaits(world, profile, turn, today);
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
  all: readonly Running[],
  profile: Pick<Profile, 'hobbies'>,
  s: { activityTypeId: Id; start: string },
): CrateRecord | undefined {
  const activity = activityOf(s.activityTypeId);
  if (!activity) return undefined;
  const running = runningOf(all, s);
  return running && !profile.hobbies.some((h) => sameFamily(h, activity.id))
    ? routineRecord(running.path)
    : sportRecord(activity);
}
