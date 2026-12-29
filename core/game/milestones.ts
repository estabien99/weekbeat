import type { Exercise, Id, IsoDate, Journey, JourneyRun, PlannedSession, PracticeSet } from '../model/types.ts';
import { MILESTONE_TUNING } from './tuning.ts';

/**
 * Hidden milestones (#177, owner decision 24.12.2026): what a person collects on a journey opens something extra: a
 * special sound for its song, an exercise beside the way, and an idea where to go next. Derived from the sets, never
 * stored. Easier variants count like harder ones, days off cost nothing, and a day adds only up to a cap, so doing a
 * lot at once is never the short way.
 */
export const FINDS = ['sound', 'exercise', 'journey'] as const;
export type Find = (typeof FINDS)[number];

export interface JourneyMilestones {
  /** Collected since the journey started, in its unit; a day's surplus over the cap is left out. */
  total: number;
  found: { find: Find; at: number; on: IsoDate }[];
  /** The next one and what it takes; the app names this one and keeps later ones hidden (#230). */
  next?: { find: Find; at: number };
}

const stepsOf = (journey: Journey) => [...journey.steps, ...(journey.fork?.branches.flatMap((b) => b.steps) ?? [])];

/** Whether an exercise counts on a journey: its steps on every direction, its find, and all their variants. */
export function journeyFamily(journey: Journey, exercises: readonly Exercise[]) {
  const family = (id: Id) => exercises.find((e) => e.id === id)?.variantOf ?? id;
  const families = new Set([...stepsOf(journey).map((s) => s.exerciseId), journey.finds.exerciseId].map(family));
  return (id: Id | undefined) => id !== undefined && families.has(family(id));
}

export function journeyMilestones(input: {
  journey: Journey;
  run: JourneyRun;
  /** Sets of the person; other people's are ignored. */
  sets: readonly PracticeSet[];
  /** Finished workouts with one of the exercises count as practice days. */
  sessions?: readonly PlannedSession[];
  exercises: readonly Exercise[];
}): JourneyMilestones {
  const { journey, run, sets, sessions = [], exercises } = input;
  const { unit } = journey.finds;
  const { at, perDay } = MILESTONE_TUNING[unit];
  const counts = journeyFamily(journey, exercises);

  const days = new Map<IsoDate, number>();
  const add = (when: string, amount: number) => {
    const day = when.slice(0, 10);
    if (day >= run.startedOn && amount > 0) days.set(day, Math.min(perDay, (days.get(day) ?? 0) + amount));
  };
  for (const s of sets) {
    if (s.profileId !== run.profileId || !counts(s.exerciseId)) continue;
    add(s.at, unit === 'days' ? 1 : (s[unit] ?? 0));
  }
  if (unit === 'days') {
    for (const s of sessions) {
      if (s.profileId === run.profileId && s.status === 'done' && s.workout?.exerciseIds.some(counts)) add(s.start, 1);
    }
  }

  let total = 0;
  const found: JourneyMilestones['found'] = [];
  for (const [on, amount] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    total += amount;
    while (found.length < FINDS.length && total >= at[found.length]!) {
      found.push({ find: FINDS[found.length]!, at: at[found.length]!, on });
    }
  }
  const next = at[found.length];
  return { total, found, ...(next !== undefined ? { next: { find: FINDS[found.length]!, at: next } } : {}) };
}

/** What the person wrote down for their last set of the exercise (tests aside), to offer it again. */
export function lastAmount(
  sets: readonly PracticeSet[],
  profileId: Id,
  exercise: Pick<Exercise, 'id' | 'hold'>,
): number | undefined {
  const value = (s: PracticeSet) => (exercise.hold ? s.seconds : s.reps);
  const own = sets.filter(
    (s) => s.profileId === profileId && s.exerciseId === exercise.id && !s.test && value(s) !== undefined,
  );
  const last = own.reduce<PracticeSet | undefined>((a, b) => (a && a.at > b.at ? a : b), undefined);
  return last && value(last);
}
