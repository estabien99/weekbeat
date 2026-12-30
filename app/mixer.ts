import {
  PATHS,
  WORKOUT_TEMPLATES,
  activeEnrollment,
  blockActive,
  collectProgress,
  countsForNumber,
  buildWorkout,
  focusRun,
  forkRhythm,
  goalCovers,
  inPool,
  isPaused,
  journeyChallenges,
  journeyMilestones,
  leadsTo,
  matchesSuggestion,
  mergedSessions,
  pairHas,
  pathById,
  pathProgress,
  startWorkoutWith,
  storyState,
  toIsoDate,
  weekHistory,
  weekOf,
  type ActivityType,
  type BigGoal,
  type CollectProgress,
  type Equipment,
  type Exercise,
  type Find,
  type GoalProgress,
  instrumentOf,
  type I18nText,
  type Id,
  type Instrument,
  type IsoDate,
  type JourneyRun,
  type Pair,
  type PairState,
  type Path,
  type PathEnrollment,
  type PathStepGoal,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
  type WayWeek,
  type YearGoal,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { wayFrom } from './bigGoal.ts';
import { addsTo, collectInput } from './collect.ts';
import { challengeOpen } from './challengeText.ts';
import { goalOffers } from './crate.ts';
import { nextPairs, pairsOf } from './pairs.ts';
import { isPlain } from './plain.ts';
import { pathInputFor, type PathWorld } from './practiceData.ts';
import { STORIES } from './stories/index.ts';
import { poolJourney } from './surpriseJourney.ts';

/**
 * What "Entdecken" is about: what the person does, what grows from it, their goals and what opens next, joined by
 * cables. Derived only; every cable stands for something the planner or the game really counts.
 */
export type Row = 'does' | 'grows' | 'goals' | 'opens';

type Kinds =
  /** An activity, or all strength training as one; without any, sessions of every kind. */
  | { kind: 'sport'; name?: I18nText; strength?: true; done: number; planned: number; activityIds?: Id[] }
  | { kind: 'mini'; days: number }
  | { kind: 'long'; way?: WayWeek }
  | { kind: 'skill'; name: I18nText; step?: number; of: number; fork?: true }
  | { kind: 'block'; name?: I18nText }
  | { kind: 'rhythm'; enrollment: PathEnrollment; name: I18nText }
  | { kind: 'goal'; progress: GoalProgress; several: boolean; paused: boolean }
  | { kind: 'big'; goal: BigGoal; way: WayWeek[] }
  /** So much in a year or so many repetitions; only counted, never planned. */
  | { kind: 'collected'; progress: CollectProgress }
  | { kind: 'step'; name: I18nText }
  | { kind: 'fork'; found: boolean; rhythm: I18nText; walking: boolean }
  | { kind: 'challenge'; unit: 'reps' | 'seconds' | 'days'; target: number }
  | { kind: 'find'; find: Find; name?: I18nText; unit: 'reps' | 'seconds' | 'days'; done: number; target: number }
  /** A skill and an activity that open an extra together. */
  | { kind: 'pair'; state: PairState; skill: I18nText }
  | { kind: 'story'; name: I18nText; episode: number; of: number; ready: boolean }
  /** Sockets, to plug in something to learn or one more goal. */
  | { kind: 'learn' }
  | { kind: 'aim' };

/** `place`: the instrument on the stage that plays it. */
export type Pad = { id: string; row: Row; place?: Instrument } & Kinds;
export type Wire = readonly [from: string, to: string];

export interface Mixer {
  pads: Pad[];
  wires: Wire[];
}

export interface MixerInput {
  profile: Profile;
  today: IsoDate;
  /** The household's data; other people's rows are ignored. */
  world: PathWorld;
  runs: readonly JourneyRun[];
  sets: readonly PracticeSet[];
  gear?: readonly Equipment[];
}

const LATELY_DAYS = 28;

interface Sport {
  id: string;
  activities: ActivityType[];
  done: number;
  planned: number;
  lately: number;
}

const activityOf = (id: Id) => activityCatalogue.find((a) => a.id === id);
const exerciseOf = (id: Id): Exercise | undefined => exerciseLibrary.find((e) => e.id === id);
/** The instrument a routine makes play: the kind of movement its first step asks for. */
export function placeOfPath(path: Path): Instrument {
  const goal = path.steps[0]!.goal;
  if (goal.kind === 'minutes') return goal.categories ? instrumentOf({ category: goal.categories[0]! }) : 'bass';
  if (goal.kind !== 'days') return 'percussion';
  const category = goal.categories?.[0] ?? activityOf(goal.activityIds?.[0] ?? '')?.category;
  return category ? instrumentOf({ category }) : 'bass';
}
const plus = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  x.setDate(x.getDate() + n);
  return toIsoDate(x);
};

/** What the person does, most wanted first: what their goals are about, then what they did most lately. */
function sportsOf({ profile, today, world }: MixerInput, monday: IsoDate): Sport[] {
  const off = new Set(profile.activityMix?.flatMap((m) => (m.amount === 'off' ? [m.activityTypeId] : [])));
  const since = plus(today, -LATELY_DAYS);
  const nextWeek = plus(monday, 7);
  const sessions = mergedSessions(
    world.logs.filter((l) => l.profileId === profile.id),
    world.planned,
  ).filter((s) => s.primary.start >= since);
  const inPlan = world.planned.filter(
    (s) => s.profileId === profile.id && s.status === 'accepted' && s.start >= monday && s.start < nextWeek,
  );
  const planned = inPlan.filter((s) => s.start >= today);
  const strengthGoal = profile.goals.some((g) => g.categories?.includes('strength'));
  const ids = new Set([
    ...profile.goals.flatMap((g) => g.activityTypeIds ?? []),
    ...yearGoalsOf(profile, today).flatMap((g) => g.activityTypeIds?.slice(0, 1) ?? []),
    ...profile.hobbies,
    ...sessions.map((s) => s.primary.activityTypeId),
    ...inPlan.map((s) => s.activityTypeId),
  ]);
  // Switched off, but in this week all the same: then it plays.
  const inWeek = new Set([
    ...sessions.filter((s) => s.primary.start >= monday).map((s) => s.primary.activityTypeId),
    ...inPlan.map((s) => s.activityTypeId),
  ]);
  const sports = new Map<string, Sport>();
  const add = (id: string, activity?: ActivityType) => {
    const sport = sports.get(id) ?? { id, activities: [], done: 0, planned: 0, lately: 0 };
    if (activity) sport.activities.push(activity);
    sports.set(id, sport);
  };
  for (const id of ids) {
    const activity = activityOf(id);
    if (activity && (!off.has(id) || inWeek.has(id))) add(activity.category === 'strength' ? 'strength' : id, activity);
  }
  if (strengthGoal && !sports.has('strength')) add('strength');
  for (const s of sports.values()) {
    const has = (id: Id) => s.activities.some((a) => a.id === id);
    const own = sessions.filter((x) => has(x.primary.activityTypeId));
    s.lately = own.length;
    s.done = own.filter((x) => x.primary.start >= monday && x.primary.start < nextWeek).length;
    s.planned = planned.filter((x) => has(x.activityTypeId)).length;
  }
  const wanted = (s: Sport) =>
    profile.goals.some((g) => isAbout(g) && feedsGoal(s, g))
      ? 2
      : Number(yearGoalsOf(profile, today).some((g) => isAbout(g) && s.activities.some((a) => addsTo(g, a))));
  return [...sports.values()].sort((a, b) => wanted(b) - wanted(a) || b.lately - a.lately || b.planned - a.planned);
}

/** The year goals that count now. */
const yearGoalsOf = (profile: Profile, today: IsoDate) =>
  (profile.collectGoals ?? []).filter((g) => g.kind === 'year' && String(g.year) === today.slice(0, 4)) as YearGoal[];

const isAbout = (g: Pick<GoalProgress['goal'], 'categories' | 'activityTypeIds'>) =>
  !!g.categories?.length || !!g.activityTypeIds?.length;

const feedsGoal = (s: Sport, goal: GoalProgress['goal']): boolean =>
  !isAbout(goal) ||
  s.activities.some((a) => goalCovers(goal, a)) ||
  (s.id === 'strength' && !!goal.categories?.includes('strength'));

/** Whether sessions of the sport count for the step the routine is at. */
const feedsStep = (s: Sport, goal: PathStepGoal): boolean => {
  if (goal.kind === 'minutes') {
    return !goal.categories || s.activities.some((a) => goal.categories!.includes(a.category));
  }
  if (goal.kind !== 'days') return false;
  const { categories, minImpact, activityIds } = goal;
  return (
    (s.id === 'strength' && !!categories?.includes('strength')) ||
    s.activities.some((a) => matchesSuggestion(a, { categories, minImpact }) || !!activityIds?.includes(a.id))
  );
};

/** Whether one of Weekbeat's workouts would start with the exercise. */
const inWorkouts = (exercise: Exercise, gear: readonly Equipment[]): boolean =>
  WORKOUT_TEMPLATES.some((template) => {
    const plain = buildWorkout(template, exerciseLibrary, knowledgeRules);
    const built = startWorkoutWith(plain, template, exercise, exerciseLibrary, knowledgeRules, gear);
    return built.exerciseIds[0] === exercise.id;
  });

export function mixerOf(input: MixerInput): Mixer {
  const { profile, today, world, runs, sets, gear = [] } = input;
  const monday = toIsoDate(weekOf(new Date(`${today}T12:00`))[0]!);
  const mine = <T extends { profileId: Id }>(rows: readonly T[]) => rows.filter((r) => r.profileId === profile.id);
  const logs = mine(world.logs);
  const planned = mine(world.planned);
  const blocks: PracticeBlock[] = mine(world.blocks);
  const plain = isPlain(profile);
  const paused = isPaused(profile, today);
  const pads: Pad[] = [];
  const wires: Wire[] = [];

  // You do
  const sports = sportsOf(input, monday);
  const sportPads = sports.map((s) => `sport:${s.id}`);
  for (const s of sports) {
    pads.push({
      id: `sport:${s.id}`,
      row: 'does',
      place: s.id === 'strength' ? 'drums' : instrumentOf(s.activities[0]!),
      kind: 'sport',
      ...(s.id === 'strength' ? { strength: true as const } : { name: s.activities[0]!.name }),
      done: s.done,
      planned: s.planned,
      activityIds: s.activities.map((a) => a.id),
    });
  }
  if (sports.length === 0) pads.push({ id: 'sport:any', row: 'does', kind: 'sport', done: 0, planned: 0 });
  const thisWeek = (at: string) => at.slice(0, 10) >= monday && at.slice(0, 10) <= today;
  const miniDays = new Set(
    [...mine(sets).map((s) => s.at), ...logs.filter((l) => l.micro).map((l) => l.start)]
      .filter(thisWeek)
      .map((at) => at.slice(0, 10)),
  );
  pads.push({ id: 'mini', row: 'does', place: 'percussion', kind: 'mini', days: miniDays.size });

  // What grows, and what opens from it
  const opens: Pad[] = [];
  const goal = profile.bigGoal && profile.bigGoal.date >= today ? profile.bigGoal : undefined;
  const way = goal ? wayFrom(goal, profile.id, logs, planned, today) : [];
  if (goal) {
    const activity = activityOf(goal.activityTypeId);
    pads.push({
      id: 'long',
      row: 'grows',
      ...(activity ? { place: instrumentOf(activity) } : {}),
      kind: 'long',
      way: way[0],
    });
    for (const s of sports) if (s.activities.some((a) => leadsTo(goal, a.id))) wires.push([`sport:${s.id}`, 'long']);
    wires.push(['long', 'big']);
  }

  const focus = focusRun({
    journeys,
    runs: mine(runs),
    sets: mine(sets),
    blocks,
    sessions: planned,
    exercises: exerciseLibrary,
  });
  const long = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind);
  const micro = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind, 'micro');
  if (focus) {
    const { journey, run, progress } = focus;
    const at = progress.current;
    const exercise = at === undefined ? undefined : exerciseOf(progress.steps[at]!.step.exerciseId);
    pads.push({
      id: 'skill',
      row: 'grows',
      place: poolJourney(journey) ? 'synth' : 'percussion',
      kind: 'skill',
      name: exercise?.name ?? journey.name,
      ...(at === undefined ? {} : { step: at + 1 }),
      of: progress.steps.length,
      ...(progress.atFork ? { fork: true as const } : {}),
    });
    if (exercise && inPool(exercise)) {
      // Practised on days at the pool only (#230).
      for (const s of sports)
        if (s.activities.some((a) => a.category === 'swimming')) wires.push([`sport:${s.id}`, 'skill']);
    } else if (exercise) {
      wires.push(['mini', 'skill']);
      if (sports.some((s) => s.id === 'strength') && inWorkouts(exercise, gear))
        wires.push(['sport:strength', 'skill']);
    }
    const next = at === undefined ? undefined : progress.steps[at + 1];
    const nextExercise = next && exerciseOf(next.step.exerciseId);
    if (nextExercise) {
      opens.push({ id: 'step', row: 'opens', kind: 'step', name: nextExercise.name });
      wires.push(['skill', 'step']);
    }
    // The skill and a routine open the fork together.
    const rhythm = forkRhythm({
      journey,
      paths: PATHS,
      profile,
      enrollments: world.enrollments,
      logs: world.logs,
      planned: world.planned,
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today,
    });
    if (rhythm && !progress.branch && !nextExercise) {
      opens.push({
        id: 'fork',
        row: 'opens',
        kind: 'fork',
        found: !!progress.atFork && rhythm.met,
        rhythm: rhythm.path.name,
        walking: long?.pathId === rhythm.path.id,
      });
      wires.push(['skill', 'fork']);
      if (long?.pathId === rhythm.path.id) wires.push(['rhythm', 'fork']);
    }
    if (!plain) {
      const facts = { journey, run, sets: mine(sets), sessions: planned, exercises: exerciseLibrary };
      const challenge = challengeOpen(
        profile,
        today,
        journeyChallenges({ ...facts, progress, today, restDays: profile.restDays }),
      );
      const { next: find, total } = journeyMilestones(facts);
      if (challenge) {
        const { unit } = journey.finds;
        opens.push({ id: 'extra', row: 'opens', kind: 'challenge', unit, target: challenge.target });
        wires.push(['skill', 'extra']);
      }
      if (find && (!challenge || profile.style === 'personal')) {
        const { unit, exerciseId, journeyId } = journey.finds;
        const name =
          find.find === 'exercise'
            ? exerciseOf(exerciseId)?.name
            : find.find === 'journey'
              ? journeys.find((j) => j.id === journeyId)?.name
              : undefined;
        opens.push({
          id: 'find',
          row: 'opens',
          kind: 'find',
          find: find.find,
          ...(name ? { name } : {}),
          unit,
          done: total,
          target: find.at,
        });
        // Workouts count as days of practice, but their repetitions are not added up.
        wires.push([unit === 'days' ? 'skill' : 'mini', 'find']);
      }
      // Only what this skill and an activity on the desk really open together; a new one stays for a week.
      const feeds = (p: Pair) => sports.filter((s) => s.activities.some((a) => pairHas(p, a)));
      const pairs = pairsOf(profile, today, world, { runs, sets }).filter(
        (s) => s.pair.journeyIds.includes(journey.id) && feeds(s.pair).length > 0,
      );
      const fresh = pairs.filter((s) => s.openedOn && s.openedOn > plus(today, -7));
      for (const state of [...fresh, ...nextPairs(pairs, profile)]) {
        const id = `pair:${state.pair.id}`;
        const from = journeys.find((j) => j.id === state.journeyId) ?? journey;
        opens.push({ id, row: 'opens', kind: 'pair', state, skill: from.name });
        // Steps of another skill may already be there; then this one adds nothing.
        if (from === journey || state.skill.done < state.skill.target) wires.push(['skill', id]);
        for (const s of feeds(state.pair)) wires.push([`sport:${s.id}`, id]);
      }
    }
  } else {
    pads.push({ id: 'learn', row: 'grows', place: 'percussion', kind: 'learn' });
  }

  const block = [...blocks].sort((a, b) => b.startOn.localeCompare(a.startOn)).find((b) => blockActive(b, today));
  if (block) {
    pads.push({
      id: 'block',
      row: 'grows',
      place: 'percussion',
      kind: 'block',
      name: exerciseOf(block.exerciseId)?.name,
    });
    wires.push(['mini', 'block']);
  }
  for (const [id, enrollment] of [
    ['rhythm', long],
    ['breaks', micro],
  ] as const) {
    const path = enrollment && pathById(enrollment.pathId);
    if (!path) continue;
    pads.push({ id, row: 'grows', place: placeOfPath(path), kind: 'rhythm', enrollment, name: path.name });
    const progress = pathProgress(pathInputFor(world, profile, enrollment, path, today));
    const step = progress.current === undefined ? undefined : progress.steps[progress.current]!.step.goal;
    if (!step) continue;
    for (const s of sports) if (feedsStep(s, step)) wires.push([`sport:${s.id}`, id]);
    if (step.kind === 'micro') wires.push(['mini', id]);
  }

  // Goals
  const week = weekHistory({
    profile,
    logs: world.logs,
    planned: world.planned,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today,
  }).weeks.at(-1)!;
  const goals = week.goals.length > 0 ? week.goals : profile.goals.map((g) => ({ goal: g, done: 0, reached: false }));
  goals.forEach((progress, i) => {
    const id = `goal:${i}`;
    pads.push({
      id,
      row: 'goals',
      kind: 'goal',
      progress,
      several: goals.length > 1,
      paused: paused || week.status === 'paused',
    });
    for (const s of sports) if (feedsGoal(s, progress.goal)) wires.push([`sport:${s.id}`, id]);
    if (sports.length === 0 && !isAbout(progress.goal)) wires.push(['sport:any', id]);
  });
  if (goal) pads.push({ id: 'big', row: 'goals', kind: 'big', goal, way });

  // Goals for a year or a number, with a cable from everything that adds to them. A year that is over is on their page.
  const facts = collectInput(profile, today, { logs, sets: mine(sets), blocks });
  const collected = (profile.collectGoals ?? [])
    .map((g) => collectProgress(g, facts))
    .filter((p) => p.state !== 'over');
  for (const progress of collected) {
    const id = `collect:${progress.goal.id}`;
    pads.push({ id, row: 'goals', kind: 'collected', progress });
    const { goal: g } = progress;
    if (g.kind === 'number') {
      wires.push(['mini', id]);
      if (block && countsForNumber(g, block.exerciseId, exerciseLibrary)) wires.push(['block', id]);
    } else if (progress.state === 'running') {
      for (const s of sports) if (s.activities.some((a) => addsTo(g, a))) wires.push([`sport:${s.id}`, id]);
      if (sports.length === 0 && !isAbout(g) && g.unit !== 'km') wires.push(['sport:any', id]);
    }
  }
  if (goalOffers(profile, today).length > 0) pads.push({ id: 'aim', row: 'goals', kind: 'aim' });

  // Every finished session tells the story on, whatever it was.
  const story = plain ? undefined : storyState(profile, STORIES, logs);
  if (story && !story.finished) {
    opens.push({
      id: 'story',
      row: 'opens',
      kind: 'story',
      name: story.story.name,
      episode: story.episode + 1,
      of: story.story.episodes.length,
      ready: story.next || story.choose,
    });
    for (const id of sportPads.length > 0 ? sportPads : ['sport:any']) wires.push([id, 'story']);
  }
  pads.push(...opens);
  return { pads, wires };
}

/** Everything a pad's cables lead to and come from, further on as well, with the pad itself. */
export function cablesOf(wires: readonly Wire[], id: string): { on: Set<string>; lit: (wire: Wire) => boolean } {
  const reach = (from: 0 | 1) => {
    const seen = new Set([id]);
    for (const at of seen) for (const w of wires) if (w[from] === at) seen.add(w[from === 0 ? 1 : 0]);
    return seen;
  };
  const [after, before] = [reach(0), reach(1)];
  return {
    on: new Set([...after, ...before]),
    lit: ([a, b]) => (after.has(a) && after.has(b)) || (before.has(a) && before.has(b)),
  };
}
