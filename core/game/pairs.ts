import { mergedSessions } from '../model/merge.ts';
import type {
  ActivityCategory,
  ActivityType,
  Badge,
  Exercise,
  Id,
  IsoDate,
  Journey,
  JourneyRun,
  LoggedActivity,
  PlannedSession,
  PracticeBlock,
  PracticeSet,
  Profile,
} from '../model/types.ts';
import { toIsoDate, weekOf } from '../week.ts';
import { journeyProgress } from './journeys.ts';
import { pausePeriods } from './state.ts';
import { PAIR_TUNING } from './tuning.ts';

/**
 * Two things together (#230): a skill and an activity that open an extra when both are there, so different ways help
 * each other. The skill half is steps of one of the journeys, the other half weeks with a session of the activity, in
 * any order and with any gaps. It opens a badge and a bell in the person's track, never anything the plan needs.
 * Which things go together is a game idea without a claim about training. Derived from what is there, never stored.
 */
export interface Pair {
  id: Id;
  journeyIds: readonly Id[];
  categories?: readonly ActivityCategory[];
  activityIds?: readonly Id[];
}

export const PAIRS: readonly Pair[] = [
  { id: 'trunk-wheels', journeyIds: ['trunk', 'plank', 'out-of-the-saddle'], categories: ['cycling'] },
  {
    id: 'legs-trails',
    journeyIds: ['mountain-legs', 'sure-footed', 'squat', 'one-leg-balance'],
    activityIds: ['hiking', 'day-hike', 'trekking', 'trail-running'],
  },
  {
    id: 'spring-run',
    journeyIds: ['rope', 'bridge', 'one-leg-balance'],
    activityIds: ['jogging', 'trail-running'],
  },
  { id: 'grip-wall', journeyIds: ['climbing-grip', 'hang', 'pull-up'], categories: ['climbing'] },
  { id: 'shoulders-water', journeyIds: ['shoulders-back', 'band'], categories: ['swimming', 'water'] },
  {
    id: 'strong-calm',
    journeyIds: [
      ...['push-up', 'push-up-mix', 'dip', 'pull-up', 'l-sit', 'handstand', 'plank', 'trunk', 'bridge', 'squat'],
      ...['dumbbells', 'kettlebell', 'band', 'round-one', 'floor-get-up', 'strong-seated'],
    ],
    categories: ['mobility'],
  },
  {
    id: 'stretch-lift',
    journeyIds: [
      ...['deep-squat', 'desk-escape', 'evening', 'forward-fold', 'front-split', 'shoulders-back', 'straddle'],
      'out-of-the-saddle',
    ],
    categories: ['strength'],
  },
];

/** Whether sessions of the activity are the pair's second half. */
export const pairHas = (pair: Pair, activity: Pick<ActivityType, 'id' | 'category'>): boolean =>
  !!pair.categories?.includes(activity.category) || !!pair.activityIds?.includes(activity.id);

export interface PairState {
  pair: Pair;
  /** The started journey that is furthest for it; absent when none of them runs. */
  journeyId?: Id;
  skill: { done: number; target: number };
  weeks: { done: number; target: number };
  /** The day both halves were there. */
  openedOn?: IsoDate;
}

export interface PairInput {
  profile: Profile;
  journeys: readonly Journey[];
  /** Everything here may hold other people's rows; they are ignored. */
  runs: readonly JourneyRun[];
  sets: readonly PracticeSet[];
  blocks: readonly PracticeBlock[];
  sessions: readonly PlannedSession[];
  logs: readonly LoggedActivity[];
  exercises: readonly Exercise[];
  catalogue: readonly ActivityType[];
  today: IsoDate;
}

/** How every pair stands for the person. Paused days count nothing and cost nothing. */
export function pairStates(input: PairInput): PairState[] {
  const { profile, journeys, sets, blocks, sessions, exercises, catalogue, today } = input;
  const target = { steps: PAIR_TUNING.steps, weeks: PAIR_TUNING.weeks };
  const runs = input.runs.flatMap((run) => {
    const journey = run.profileId === profile.id && journeys.find((j) => j.id === run.journeyId);
    if (!journey) return [];
    const { steps } = journeyProgress({ journey, run, sets, blocks, sessions, exercises });
    const done = steps.filter((s) => s.state === 'done').map((s) => s.doneOn ?? run.startedOn);
    const on = done.length < target.steps ? undefined : done.slice(0, target.steps).sort().at(-1);
    return [{ journeyId: journey.id, done: Math.min(done.length, target.steps), on }];
  });
  const pauses = pausePeriods(profile, today);
  const done = mergedSessions(
    input.logs.filter((l) => l.profileId === profile.id),
    sessions,
  )
    .map((s) => ({ on: s.primary.start.slice(0, 10), activityId: s.primary.activityTypeId }))
    .filter(({ on }) => on <= today && !pauses.some((p) => p.from <= on && on <= p.to))
    .sort((a, b) => a.on.localeCompare(b.on));
  const activities = new Map(catalogue.map((a) => [a.id, a]));

  return PAIRS.map((pair) => {
    const best = runs
      .filter((r) => pair.journeyIds.includes(r.journeyId))
      .sort((a, b) => b.done - a.done || (a.on ?? '').localeCompare(b.on ?? ''))[0];
    // The first session of each week.
    const weeks = new Map<IsoDate, IsoDate>();
    for (const { on, activityId } of done) {
      const activity = activities.get(activityId);
      if (!activity || !pairHas(pair, activity)) continue;
      const monday = toIsoDate(weekOf(new Date(`${on}T12:00`))[0]!);
      if (!weeks.has(monday)) weeks.set(monday, on);
    }
    const kept = [...weeks.values()][target.weeks - 1];
    return {
      pair,
      ...(best ? { journeyId: best.journeyId } : {}),
      skill: { done: best?.done ?? 0, target: target.steps },
      weeks: { done: Math.min(weeks.size, target.weeks), target: target.weeks },
      ...(best?.on && kept ? { openedOn: best.on > kept ? best.on : kept } : {}),
    };
  });
}

/** A badge per opened pair: `pair:<id>`. */
export const pairBadges = (input: PairInput): Badge[] =>
  pairStates(input).flatMap(({ pair, openedOn }) =>
    openedOn
      ? [
          {
            id: `${input.profile.id}:pair:${pair.id}`,
            profileId: input.profile.id,
            key: `pair:${pair.id}`,
            earnedAt: openedOn,
          },
        ]
      : [],
  );
