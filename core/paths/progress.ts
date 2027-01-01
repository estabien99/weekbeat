import { pausePeriods } from '../game/state.ts';
import {
  adultWeeklyTarget,
  intensityOf,
  intensityThresholds,
  matchesSuggestion,
  moderateEquivalentMinutes,
} from '../knowledge.ts';
import { mergedSessions } from '../model/merge.ts';
import type {
  ActivityType,
  Exercise,
  Id,
  IsoDate,
  KnowledgeRule,
  LoggedActivity,
  Path,
  PathEnrollment,
  PathStep,
  PathStepGoal,
  PlannedSession,
  PracticeBlock,
  Profile,
} from '../model/types.ts';
import { toIsoDate } from '../week.ts';

export type StepState = 'done' | 'now' | 'next';

export interface StepProgress {
  step: PathStep;
  state: StepState;
  /** Day the step was met (co-op: the day the last member met it). */
  doneOn?: IsoDate;
  /** Weekly goals (`days`, `minutes`, `micro`): weeks met since the step opened (co-op: weeks every member met). */
  weeksMet?: number;
  /** Weekly goals, current step only: this week's days or minutes toward the target (co-op: the person's own). */
  thisWeek?: { done: number; target: number };
  /** Current step only: the first day that counts for it; a plan's next step begins on a Monday (#351). */
  opensOn?: IsoDate;
}

export interface PathProgress {
  path: Path;
  steps: StepProgress[];
  /** Index of the step the person is on; undefined when every step is done. */
  current?: number;
  finished: boolean;
}

export interface PathMember {
  enrollment: PathEnrollment;
  profile: Profile;
}

export interface PathInput {
  enrollment: PathEnrollment;
  path: Path;
  profile: Profile;
  /** Logs, planned sessions and blocks of the person (and of `partners`); others are ignored. */
  logs: readonly LoggedActivity[];
  planned?: readonly PlannedSession[];
  catalogue: readonly ActivityType[];
  blocks: readonly PracticeBlock[];
  /** Knowledge rules; `minutes` goals need the intensity bands and the WHO moderate/vigorous ratio. */
  rules: readonly KnowledgeRule[];
  today: IsoDate;
  /** Co-op (#107): the other members walking with the person (rows with the same `coopId`). */
  partners?: readonly PathMember[];
  /** Exercises with their `harderId` links; a `skill` step also counts blocks of harder variants (#107). */
  exercises?: readonly Exercise[];
}

/** A `days` goal's match: its categories, impact or activities, any one is enough. */
export const matchesDaysGoal = (
  activity: ActivityType,
  goal: { categories?: ActivityType['category'][]; minImpact?: ActivityType['impact']; activityIds?: Id[] },
): boolean => matchesSuggestion(activity, goal) || !!goal.activityIds?.includes(activity.id);

/** The exercise and every harder variant along its `harderId` chain. */
export function harderChain(exerciseId: Id, exercises: readonly Exercise[] = []): Set<Id> {
  const chain = new Set<Id>();
  for (let id: Id | undefined = exerciseId; id !== undefined && !chain.has(id);) {
    chain.add(id);
    id = exercises.find((e) => e.id === id)?.harderId;
  }
  return chain;
}

export const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
export const mondayOf = (d: IsoDate): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return addDays(d, -((x.getDay() + 6) % 7));
};

type WeeklyGoal = Extract<PathStepGoal, { kind: 'days' | 'minutes' | 'micro' }>;

/** What a step asks of a week; for a block the weeks that do as well, if it has any. */
export const weeklyGoalOf = (goal: PathStepGoal): WeeklyGoal | undefined =>
  goal.kind === 'block' ? goal.or : goal.kind === 'skill' ? undefined : goal;

interface Member {
  /** Week (Monday) → amount toward a weekly goal from `from` on; per goal, from the member's history. */
  weekly: (goal: WeeklyGoal, from: IsoDate) => { week: IsoDate; amount: number; reachedOn?: IsoDate }[];
  /** First retest that meets a `block` or `skill` goal from `from` on. */
  test: (goal: Extract<PathStepGoal, { kind: 'block' | 'skill' }>, from: IsoDate) => IsoDate | undefined;
}

/** One member's history, cut to their enrollment and without paused days. */
function member(m: PathMember, input: PathInput, end: IsoDate): Member {
  const { enrollment, profile } = m;
  const pauses = pausePeriods(profile, input.today);
  const inEnrollment = (d: IsoDate) => d >= enrollment.startedOn && d <= end;
  const counts = (d: IsoDate) => inEnrollment(d) && !pauses.some((p) => p.from <= d && d <= p.to);
  const activities = new Map(input.catalogue.map((a) => [a.id, a]));
  const own = input.logs.filter((l) => l.profileId === profile.id);

  // Sessions (merged, micro sessions never among them) and micro sessions, each with day, activity and minutes.
  const sessions = mergedSessions(own, input.planned ?? []).flatMap((s) => {
    const day = s.primary.start.slice(0, 10);
    const activity = activities.get(s.primary.activityTypeId);
    const minutes = Math.max(...s.logs.map((l) => l.durationMin));
    return counts(day) && activity ? [{ day, activity, minutes }] : [];
  });
  const micro = own.flatMap((l) => {
    const day = l.start.slice(0, 10);
    const activity = activities.get(l.activityTypeId);
    return l.micro && !l.mergedIntoId && counts(day) && activity ? [{ day, activity, minutes: l.durationMin }] : [];
  });

  let ratio: ((moderate: number, vigorous: number) => number) | undefined;
  const equivalent = (moderate: number, vigorous: number) => {
    if (!ratio) {
      const target = adultWeeklyTarget(input.rules);
      if (!target) throw new Error('Knowledge base has no adult weekly target');
      ratio = (m, v) => moderateEquivalentMinutes(m, v, target);
    }
    return ratio(moderate, vigorous);
  };
  const bands = () => intensityThresholds([...input.rules]);

  const weekly: Member['weekly'] = (goal, from) => {
    const weeks: ReturnType<Member['weekly']> = [];
    for (let w = mondayOf(from); w <= end; w = addDays(w, 7)) {
      const inWeek = (d: IsoDate) => d >= from && d >= w && d < addDays(w, 7);
      if (goal.kind === 'days' || goal.kind === 'micro') {
        const pool =
          goal.kind === 'days'
            ? sessions.filter((s) => matchesDaysGoal(s.activity, goal))
            : micro.filter((s) => !goal.activityIds?.length || goal.activityIds.includes(s.activity.id));
        const days = [...new Set(pool.filter((s) => inWeek(s.day)).map((s) => s.day))].sort();
        weeks.push({ week: w, amount: days.length, reachedOn: days[goal.days - 1] });
      } else {
        const t = bands();
        const pool = [...sessions, ...micro]
          .filter((s) => inWeek(s.day) && (!goal.categories?.length || goal.categories.includes(s.activity.category)))
          .sort((a, b) => a.day.localeCompare(b.day));
        let moderate = 0;
        let vigorous = 0;
        let reachedOn: IsoDate | undefined;
        for (const s of pool) {
          const band = intensityOf(s.activity.met, t);
          if (band === 'moderate') moderate += s.minutes;
          if (band === 'vigorous') vigorous += s.minutes;
          if (!reachedOn && equivalent(moderate, vigorous) >= goal.minutes) reachedOn = s.day;
        }
        weeks.push({ week: w, amount: Math.round(equivalent(moderate, vigorous)), reachedOn });
      }
    }
    return weeks;
  };

  const blocks = input.blocks.filter((b) => b.profileId === profile.id && b.retest);
  const test: Member['test'] = (goal, from) =>
    blocks
      .filter(
        (b) =>
          b.retest!.on >= from &&
          inEnrollment(b.retest!.on) &&
          (goal.kind === 'block'
            ? !goal.exerciseIds?.length || goal.exerciseIds.includes(b.exerciseId)
            : // Skill (owner decision 01.12.2026): the retest beats the block's own start test.
              harderChain(goal.exerciseId, input.exercises).has(b.exerciseId) &&
              b.startOn >= from &&
              b.retest!.reps > b.test.reps),
      )
      .map((b) => b.retest!.on)
      .sort()[0];

  return { weekly, test };
}

/** The later of two days, or undefined if either is missing (co-op: everyone must have met it). */
const latest = (a: IsoDate | undefined, b: IsoDate | undefined) => (a && b ? (a > b ? a : b) : undefined);

/**
 * A person's progress on a path, derived from their logs and blocks; nothing is stored. Steps are met in order;
 * the next step opens the day after one is met. A week without enough sessions loses nothing, paused days
 * (pause mode, health check) don't count. Co-op: a step is met when every member meets it. Same inputs, same
 * progress.
 */
export function pathProgress(input: PathInput): PathProgress {
  const { enrollment, path, profile, today } = input;
  const endOf = (e: PathEnrollment) => (e.endedOn && e.endedOn < today ? e.endedOn : today);
  const self = member({ enrollment, profile }, input, endOf(enrollment));
  const all = [self, ...(input.partners ?? []).map((p) => member(p, input, endOf(p.enrollment)))];

  const steps: StepProgress[] = [];
  let opens: IsoDate | undefined = enrollment.startedOn;
  for (const step of path.steps) {
    if (opens === undefined) {
      steps.push({ step, state: 'next' });
      continue;
    }
    const from: IsoDate = opens;
    const goal = step.goal;
    const weekly = weeklyGoalOf(goal);
    const tested =
      goal.kind === 'block' || goal.kind === 'skill' ? all.map((m) => m.test(goal, from)).reduce(latest) : undefined;
    if (!weekly) {
      steps.push(tested ? { step, state: 'done', doneOn: tested } : { step, state: 'now' });
      opens = tested ? addDays(tested, 1) : undefined;
      continue;
    }
    const target = weekly.kind === 'minutes' ? weekly.minutes : weekly.days;
    const perMember = all.map((m) => m.weekly(weekly, from));
    let weeksMet = 0;
    let doneOn: IsoDate | undefined;
    for (let i = 0; i < perMember[0]!.length && !doneOn; i++) {
      const reached = perMember.map((weeks) => weeks[i]?.reachedOn).reduce(latest);
      if (!reached) continue;
      weeksMet += 1;
      if (weeksMet >= weekly.weeks) doneOn = reached;
    }
    // A block or its weeks, whichever came first.
    if (tested && (!doneOn || tested < doneOn)) doneOn = tested;
    if (doneOn) {
      steps.push({ step, state: 'done', doneOn, weeksMet });
      // The weeks of a plan are whole ones, so what is left of this week stays free.
      opens = path.kind === 'plan' ? addDays(mondayOf(doneOn), 7) : addDays(doneOn, 1);
    } else {
      const week = mondayOf(today);
      const done = perMember[0]!.find((w) => w.week === week)?.amount ?? 0;
      steps.push({ step, state: 'now', weeksMet, thisWeek: { done, target }, opensOn: from });
      opens = undefined;
    }
  }
  const current = steps.findIndex((s) => s.state === 'now');
  return { path, steps, ...(current >= 0 ? { current } : {}), finished: current < 0 };
}

/**
 * "Auffrischen" (owner decision 01.12.2026): which step of a finished path comes back, and how it stands. The
 * step is the path's last weekly step (its target habit), or its last step. `offered`: the path is finished, the
 * week after the finish has begun and no refresher was started; `progress`: the started refresher, opened on its
 * start day and counted like any step. Once met, it is done for good.
 */
export function refresherOf(
  input: PathInput,
  progress: PathProgress,
): { step: PathStep; offered: boolean; progress?: StepProgress } | undefined {
  // A plan has an end; it can simply be plugged in again.
  if (!progress.finished || input.path.kind === 'plan') return undefined;
  const weekly = input.path.steps.filter((s) => ['days', 'minutes', 'micro'].includes(s.goal.kind));
  const step = weekly.at(-1) ?? input.path.steps.at(-1);
  const finishedOn = progress.steps.at(-1)?.doneOn;
  if (!step || !finishedOn) return undefined;
  const started = input.enrollment.refresher;
  if (!started || started.stepId !== step.id) {
    return { step, offered: !started && mondayOf(input.today) > mondayOf(finishedOn) };
  }
  // The refresher is the person's own (no co-op) and runs on after the path's enrollment ended.
  const open: PathEnrollment = { ...input.enrollment, startedOn: started.startedOn };
  delete open.endedOn;
  const run = pathProgress({ ...input, path: { ...input.path, steps: [step] }, enrollment: open, partners: [] });
  return { step, offered: false, progress: run.steps[0]! };
}

/** The person's active enrollment for a path kind (`long` by default; a path without `kind` is long). */
export function activeEnrollment(
  enrollments: readonly PathEnrollment[],
  profileId: Id,
  kindOf: (pathId: Id) => Path['kind'],
  kind: NonNullable<Path['kind']> = 'long',
): PathEnrollment | undefined {
  return enrollments.find((e) => e.profileId === profileId && !e.endedOn && (kindOf(e.pathId) ?? 'long') === kind);
}

/**
 * Co-op partners of an enrollment (#107): the other members' rows with the same `coopId` that are still active.
 * A member who leaves drops out; the others walk on, and steps only count what the remaining members met.
 */
export function coopPartners(
  enrollment: PathEnrollment,
  enrollments: readonly PathEnrollment[],
  profiles: readonly Profile[],
): PathMember[] {
  if (!enrollment.coopId) return [];
  return enrollments.flatMap((e) => {
    const profile = profiles.find((p) => p.id === e.profileId);
    return e.coopId === enrollment.coopId && e.id !== enrollment.id && !e.endedOn && profile
      ? [{ enrollment: e, profile }]
      : [];
  });
}
