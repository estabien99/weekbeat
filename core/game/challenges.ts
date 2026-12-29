import type {
  Badge,
  Exercise,
  Id,
  IsoDate,
  Journey,
  JourneyRun,
  PlannedSession,
  PracticeBlock,
  PracticeSet,
} from '../model/types.ts';
import { inPool } from '../model/exercises.ts';
import { journeyProgress, type JourneyProgress } from './journeys.ts';
import { journeyFamily } from './milestones.ts';
import { CHALLENGE_TUNING } from './tuning.ts';

/**
 * Big challenges (#177, owner decision 24.12.2026): an optional extra on every journey, a lot in one day. One shows
 * only when the person's own numbers say they are ready: the journey's skill is mastered and several other days came
 * close already. A day that was not announced that way brings nothing, so nobody gains from overdoing it. Done once,
 * a challenge stays done; the next one needs new days that come close. Derived from the sets, never stored.
 */
export interface JourneyChallenges {
  /** `branchId`: the direction it was done on, on a journey with a fork whose challenge is the way itself. */
  done: { target: number; on: IsoDate; branchId?: Id }[];
  /** The one the person is ready for, with what today has so far. */
  open?: { target: number; today: number };
}

interface ChallengeInput {
  journey: Journey;
  run: JourneyRun;
  progress: JourneyProgress;
  /** Sets of the person; other people's are ignored. */
  sets: readonly PracticeSet[];
  sessions?: readonly PlannedSession[];
  blocks?: readonly PracticeBlock[];
  exercises: readonly Exercise[];
  today: IsoDate;
  /** Planned rest days: a challenge never counts on one, so resting is never the losing choice. */
  restDays?: readonly IsoDate[];
}

/** Day the skill was mastered: every step before the fork, or all of them. */
function masteredOn({ journey, run, progress }: ChallengeInput): IsoDate | undefined {
  const steps = journey.finds.unit === 'days' ? progress.steps : progress.steps.slice(0, journey.steps.length);
  if (progress.atFork && journey.finds.unit === 'days') return undefined;
  if (steps.some((s) => s.state !== 'done')) return undefined;
  return steps
    .map((s) => s.doneOn ?? run.startedOn)
    .sort()
    .at(-1);
}

/**
 * On a stretching journey the challenge is the way itself, so what was done on one direction stays when the person
 * changes to the other; only the current direction offers one.
 */
export function journeyChallenges(input: ChallengeInput): JourneyChallenges {
  const { journey, run, progress } = input;
  // A lot in one day is no idea for the water.
  if (journey.steps.some((s) => inPool(input.exercises.find((e) => e.id === s.exerciseId)))) return { done: [] };
  const current = challengesOn(input);
  if (journey.finds.unit !== 'days' || !journey.fork) return current;
  const done = journey.fork.branches.flatMap((b) => {
    const way =
      b.id === progress.branch?.id
        ? current
        : challengesOn({ ...input, progress: journeyProgress({ ...input, run: { ...run, branchId: b.id } }) });
    return way.done.map((d) => ({ ...d, branchId: b.id }));
  });
  return { ...current, done: done.sort((a, b) => a.on.localeCompare(b.on)) };
}

function challengesOn(input: ChallengeInput): JourneyChallenges {
  const { journey, run, progress, sets, sessions = [], exercises, today } = input;
  const { unit } = journey.finds;
  const mastered = masteredOn(input);
  if (!mastered) return { done: [] };

  const days = new Map<IsoDate, number>();
  let targets: readonly number[];
  if (unit === 'days') {
    // Nothing to add up here: every step of the way once, on one day.
    const way = new Set(progress.steps.map((s) => s.step.exerciseId));
    targets = [way.size];
    const seen = new Map<IsoDate, Set<string>>();
    const use = (at: string, id: string | undefined) => {
      const day = at.slice(0, 10);
      if (id && way.has(id)) seen.set(day, (seen.get(day) ?? new Set()).add(id));
    };
    for (const s of sets) if (s.profileId === run.profileId) use(s.at, s.exerciseId);
    for (const s of sessions) {
      if (s.profileId === run.profileId && s.status === 'done')
        s.workout?.exerciseIds.forEach((id) => use(s.start, id));
    }
    for (const [day, ids] of seen) days.set(day, ids.size);
  } else {
    targets = CHALLENGE_TUNING.targets[unit];
    const counts = journeyFamily(journey, exercises);
    for (const s of sets) {
      if (s.profileId !== run.profileId || !counts(s.exerciseId)) continue;
      const day = s.at.slice(0, 10);
      days.set(day, (days.get(day) ?? 0) + (s[unit] ?? 0));
    }
  }

  const done: JourneyChallenges['done'] = [];
  let close: number[] = [];
  const ready = (target: number) =>
    unit === 'days' ||
    close.filter((n) => n >= target * CHALLENGE_TUNING.closeShare).length >= CHALLENGE_TUNING.closeDays;
  for (const [on, amount] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    if (on > today) break;
    const target = targets[done.length];
    if (target === undefined) break;
    // Ready on an earlier day, never through the big day itself.
    if (on > mastered && !input.restDays?.includes(on) && amount >= target && ready(target)) {
      done.push({ target, on });
      close = [];
    } else if (on < today) close.push(amount);
  }
  const next = targets[done.length];
  const open = next !== undefined && today > mastered && done.at(-1)?.on !== today && ready(next);
  return { done, ...(open ? { open: { target: next, today: days.get(today) ?? 0 } } : {}) };
}

/** A badge per challenge done: `challenge:<journeyId>:<target>`, plus the direction where it matters. Never taken away. */
export function challengeBadges(
  input: Omit<ChallengeInput, 'journey' | 'run' | 'progress'> & {
    journeys: readonly Journey[];
    runs: readonly JourneyRun[];
    blocks: readonly PracticeBlock[];
  },
): Badge[] {
  return input.runs.flatMap((run) => {
    const journey = input.journeys.find((j) => j.id === run.journeyId);
    if (!journey) return [];
    const progress = journeyProgress({ ...input, journey, run });
    return journeyChallenges({ ...input, journey, run, progress }).done.map(({ target, on, branchId }) => {
      const key = `challenge:${journey.id}:${target}${branchId ? `:${branchId}` : ''}`;
      return { id: `${run.profileId}:${key}`, profileId: run.profileId, key, earnedAt: on };
    });
  });
}
