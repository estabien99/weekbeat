import type {
  Exercise,
  Id,
  IsoDate,
  Journey,
  JourneyBranch,
  JourneyRun,
  JourneyStep,
  PlannedSession,
  PracticeBlock,
  PracticeSet,
} from '../model/types.ts';

/**
 * Progress on a journey (#139), derived from the person's own sets and tests. Steps open one after the other and stay
 * open: an unlocked skill is free to practise for good. Nothing runs out and nothing is taken back.
 */

/** A test result: repetitions, or seconds for an exercise that is held. */
export interface SkillTest {
  on: IsoDate;
  value: number;
}

export interface JourneyStepProgress {
  step: JourneyStep;
  state: 'done' | 'now' | 'next';
  /** Day it was met; absent for steps the person already knew. */
  doneOn?: IsoDate;
  known?: true;
  /** The person's best number for the exercise so far, from a test or a set, at any time. */
  best?: SkillTest;
  /** `beat`, done step: the own number that was beaten and the one that did it. */
  beat?: { from: SkillTest; to: SkillTest };
  /** `beat`, current step: the own number to beat; absent until there is one. */
  toBeat?: SkillTest;
  /** `practise`, current step: different days with a set so far. */
  days?: number;
}

export interface JourneyProgress {
  steps: JourneyStepProgress[];
  /** Index of the step the person is on; absent when all are done. */
  current?: number;
  finished: boolean;
  /** The direction taken at the fork; its steps follow the shared ones. */
  branch?: JourneyBranch;
  /** Every step before the fork is met and no direction taken yet. */
  atFork?: true;
}

/**
 * The direction a run follows: the one taken, else one the person already said they can do a step of (from before
 * journeys had forks), so nobody finds a step closed that was open.
 */
export const branchOf = (journey: Journey, run: Pick<JourneyRun, 'branchId' | 'knownStepIds'>) =>
  journey.fork?.branches.find((b) => b.id === run.branchId) ??
  journey.fork?.branches.find((b) => b.steps.some((s) => run.knownStepIds?.includes(s.id)));

/** The person's tests of an exercise, oldest first: from sets and, for repetitions, from their Übungsblöcke. */
export function skillTests(
  profileId: Id,
  exercise: Pick<Exercise, 'id' | 'hold'>,
  sets: readonly PracticeSet[],
  blocks: readonly PracticeBlock[] = [],
): SkillTest[] {
  const tests = sets.flatMap((s): SkillTest[] => {
    const value = exercise.hold ? s.seconds : s.reps;
    const mine = s.profileId === profileId && s.test && s.exerciseId === exercise.id;
    return mine && value !== undefined ? [{ on: s.at.slice(0, 10), value }] : [];
  });
  if (!exercise.hold) {
    for (const b of blocks) {
      if (b.profileId !== profileId || b.exerciseId !== exercise.id) continue;
      for (const t of [b.test, b.retest]) if (t) tests.push({ on: t.on, value: t.reps });
    }
  }
  return tests.sort((a, b) => a.on.localeCompare(b.on) || a.value - b.value);
}

/** Sets with a number, oldest first: what the person did without calling it a test (#288). */
function numberedSets(profileId: Id, exercise: Pick<Exercise, 'id' | 'hold'>, sets: readonly PracticeSet[]) {
  const plain = sets.flatMap((s) => (s.test ? [] : [{ ...s, test: true as const }]));
  return skillTests(profileId, exercise, plain);
}

const best = (tests: readonly SkillTest[]): SkillTest | undefined =>
  tests.reduce<SkillTest | undefined>((top, t) => (top && top.value >= t.value ? top : t), undefined);

/**
 * `beat`: the mark to beat is the person's newest test from before the step opened, else a set with a number from
 * before, else their first number since. More on a later day meets the step; the same day never does, so nobody tests
 * themselves empty in one go.
 */
function beatGoal(
  tests: readonly SkillTest[],
  sets: readonly SkillTest[],
  opens: IsoDate,
): { toBeat?: SkillTest; beaten?: SkillTest } {
  const before = (list: readonly SkillTest[]) => list.filter((t) => t.on < opens).at(-1);
  const since = [...tests, ...sets]
    .filter((t) => t.on >= opens)
    .sort((a, b) => a.on.localeCompare(b.on) || a.value - b.value);
  const toBeat = before(tests) ?? before(sets) ?? since[0];
  if (!toBeat) return {};
  const beaten = since.find((t) => t.on > toBeat.on && t.value > toBeat.value);
  return { toBeat, ...(beaten ? { beaten } : {}) };
}

/** Starts of the person's finished workouts that had one of the exercises. */
const doneWorkouts = (profileId: Id, sessions: readonly PlannedSession[] = [], exerciseIds: readonly Id[]) =>
  sessions
    .filter(
      (s) =>
        s.profileId === profileId &&
        s.status === 'done' &&
        s.workout?.exerciseIds.some((id) => exerciseIds.includes(id)),
    )
    .map((s) => s.start);

interface ProgressInput {
  journey: Journey;
  run: JourneyRun;
  /** Sets and blocks of the person; other people's are ignored. */
  sets: readonly PracticeSet[];
  blocks?: readonly PracticeBlock[];
  /** Planned sessions: a finished workout counts as a day of practice for each of its exercises (#177). */
  sessions?: readonly PlannedSession[];
  exercises: readonly Exercise[];
}

/**
 * Numbers of plain sets count like tests (#288). Until then only tests did: a step they had opened stays open, even
 * where a set in between would now ask for more.
 */
export const journeyProgress = (input: ProgressInput): JourneyProgress => walk(input, walk(input));

/** `opened`: the progress from tests alone, which nothing takes back; without it only tests count. */
function walk(input: ProgressInput, opened?: JourneyProgress): JourneyProgress {
  const { journey, run, sets, exercises } = input;
  const branch = branchOf(journey, run);
  const steps: JourneyStepProgress[] = [];
  let opens: IsoDate | undefined = run.startedOn;
  for (const step of [...journey.steps, ...(branch?.steps ?? [])]) {
    const exercise = exercises.find((e) => e.id === step.exerciseId);
    const tests = exercise ? skillTests(run.profileId, exercise, sets, input.blocks) : [];
    const plain = exercise && opened ? numberedSets(run.profileId, exercise, sets) : [];
    const top = best([...tests, ...plain]);
    const base = { step, ...(top ? { best: top } : {}) };
    if (opens === undefined) {
      steps.push({ ...base, state: 'next' });
      continue;
    }
    if (run.knownStepIds?.includes(step.id)) {
      steps.push({ ...base, state: 'done', known: true });
      continue;
    }
    const from: IsoDate = opens;
    let doneOn: IsoDate | undefined;
    let beat: JourneyStepProgress['beat'];
    let now: Pick<JourneyStepProgress, 'toBeat' | 'days'>;
    if (step.goal.kind === 'beat') {
      const goal = beatGoal(tests, plain, from);
      const old = opened?.steps[steps.length];
      doneOn = goal.beaten?.on;
      if (goal.toBeat && goal.beaten) beat = { from: goal.toBeat, to: goal.beaten };
      if (old?.doneOn && (!doneOn || old.doneOn < doneOn)) [doneOn, beat] = [old.doneOn, old.beat];
      now = goal.toBeat ? { toBeat: goal.toBeat } : {};
    } else {
      const practised = [
        ...sets.filter((s) => s.profileId === run.profileId && s.exerciseId === step.exerciseId).map((s) => s.at),
        ...doneWorkouts(run.profileId, input.sessions, [step.exerciseId]),
      ];
      const days = [...new Set(practised.map((at) => at.slice(0, 10)))].filter((d) => d >= from).sort();
      doneOn = days[step.goal.days - 1];
      now = { days: days.length };
    }
    steps.push(
      doneOn ? { ...base, state: 'done', doneOn, ...(beat ? { beat } : {}) } : { ...base, state: 'now', ...now },
    );
    opens = doneOn;
  }
  const current = steps.findIndex((s) => s.state === 'now');
  const atFork = current < 0 && !!journey.fork && !branch;
  return {
    steps,
    ...(current >= 0 ? { current } : {}),
    finished: current < 0 && !atFork,
    ...(branch ? { branch } : {}),
    ...(atFork ? { atFork } : {}),
  };
}

/**
 * The journey in focus: of the ones still open, the one the person last practised or started. Finished journeys only
 * count when nothing else is open, resting ones never. Derived, so nobody has to choose or keep it up to date.
 */
export function focusRun(input: {
  journeys: readonly Journey[];
  runs: readonly JourneyRun[];
  sets: readonly PracticeSet[];
  blocks?: readonly PracticeBlock[];
  sessions?: readonly PlannedSession[];
  exercises: readonly Exercise[];
}): { journey: Journey; run: JourneyRun; progress: JourneyProgress } | undefined {
  const { sets, blocks = [], sessions, exercises } = input;
  const all = input.runs.flatMap((run) => {
    if (run.resting) return [];
    const journey = input.journeys.find((j) => j.id === run.journeyId);
    if (!journey) return [];
    const progress = journeyProgress({ journey, run, sets, blocks, sessions, exercises });
    const mine = (x: { profileId: Id; exerciseId?: Id }) =>
      x.profileId === run.profileId && progress.steps.some((s) => s.step.exerciseId === x.exerciseId);
    const days = [
      run.startedOn,
      ...sets.filter(mine).map((s) => s.at.slice(0, 10)),
      ...blocks.filter(mine).map((b) => b.startOn),
      ...doneWorkouts(
        run.profileId,
        sessions,
        progress.steps.map((s) => s.step.exerciseId),
      ).map((at) => at.slice(0, 10)),
    ].sort();
    return [{ journey, run, last: days.at(-1)!, progress }];
  });
  const first = all.sort(
    (a, b) =>
      Number(a.progress.finished) - Number(b.progress.finished) ||
      b.last.localeCompare(a.last) ||
      b.run.startedOn.localeCompare(a.run.startedOn) ||
      a.run.id.localeCompare(b.run.id),
  )[0];
  return first && { journey: first.journey, run: first.run, progress: first.progress };
}
