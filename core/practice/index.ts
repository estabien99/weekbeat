import { pausePeriods } from '../game/state.ts';
import { doseFor } from '../knowledge.ts';
import { blockEnd, blockLastDay } from '../model/practice.ts';
import type { Exercise, Id, IsoDate, KnowledgeRule, PracticeBlock, PracticeSet, Profile } from '../model/types.ts';
import { isoWeekday, toIsoDate } from '../week.ts';

/**
 * Übungsblöcke (#66): the day target and the progress of a block, derived from the person's own test, the
 * sourced dose rules and the sets done. Nothing here is stored. See knowledge/SOURCES.md → "Übungsblöcke".
 */

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/** Day target of a block, relative to the own test. */
export interface PracticeDose {
  /** Sets per practice day the person may choose from. */
  sets: { min: number; max: number };
  /** Repetitions per set: the tested maximum minus the repetitions kept in reserve (never to failure). */
  reps: { min: number; max: number };
  /** Even one repetition with the reserve kept is too much: offer the easier variant instead. */
  tooHard: boolean;
  ruleIds: Id[];
}

/**
 * Whether an exercise can be practised as a block: a repetition exercise (holds have no sourced dose yet) whose
 * category has both a sets and an effort rule.
 */
export function practiceUsable(e: Exercise, rules: readonly KnowledgeRule[]): boolean {
  const dose = doseFor(e.category, rules);
  return !e.hold && !!dose?.sets && !!dose.repsInReserve;
}

/** The day target for a tested maximum of `testReps`; undefined when the exercise can't be a block. */
export function practiceDose(e: Exercise, testReps: number, rules: readonly KnowledgeRule[]): PracticeDose | undefined {
  if (!practiceUsable(e, rules)) return undefined;
  const dose = doseFor(e.category, rules)!;
  const rir = dose.repsInReserve!;
  const most = testReps - rir.min;
  return {
    sets: dose.sets!,
    reps: { min: Math.max(1, testReps - rir.max), max: Math.max(1, most) },
    tooHard: most < 1,
    ruleIds: dose.ruleIds,
  };
}

export interface BlockDay {
  date: IsoDate;
  sets: number;
  /** All of the day's sets are done. */
  done: boolean;
  /** Paused (pause mode or health check): not counted, not missed. */
  paused: boolean;
}

export interface BlockProgress {
  /** The block's practice days (its chosen weekdays) up to its end. */
  days: BlockDay[];
  /** Practice days not paused: the days the block can count. */
  plannedDays: number;
  doneDays: number;
  /** Today's sets, when today is a practice day of the running block. */
  today?: { sets: number; target: number; paused: boolean };
  /** The last planned day has come: time for the retest (not after an early end, e.g. stop on pain). */
  retestDue: boolean;
  /** Retest minus start test, once the retest is in. */
  change?: number;
}

/**
 * Progress of a block on `today`. A missed day only isn't done: nothing is lost, and paused days drop out of
 * the count. Same inputs, same progress.
 */
export function blockProgress(
  block: PracticeBlock,
  sets: readonly PracticeSet[],
  profile: Profile,
  today: IsoDate,
): BlockProgress {
  const pauses = pausePeriods(profile, today);
  const paused = (d: IsoDate) => pauses.some((p) => p.from <= d && d <= p.to);
  const perDay = new Map<IsoDate, number>();
  for (const s of sets) {
    if (s.blockId !== block.id) continue;
    const d = s.at.slice(0, 10);
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const end = blockEnd(block);
  const days: BlockDay[] = [];
  for (let d = block.startOn; d <= end; d = addDays(d, 1)) {
    if (!block.weekdays.includes(isoWeekday(new Date(`${d}T12:00`)))) continue;
    const n = perDay.get(d) ?? 0;
    days.push({ date: d, sets: n, done: n >= block.setsPerDay, paused: paused(d) });
  }
  const counted = days.filter((d) => !d.paused);
  const t = days.find((d) => d.date === today);
  const closed = !!block.retest || (!!block.endedOn && block.endedOn <= today);
  return {
    days,
    plannedDays: counted.length,
    doneDays: counted.filter((d) => d.done).length,
    ...(t && !closed ? { today: { sets: t.sets, target: block.setsPerDay, paused: t.paused } } : {}),
    retestDue: !block.retest && !block.endedOn && today >= blockLastDay(block),
    ...(block.retest ? { change: block.retest.reps - block.test.reps } : {}),
  };
}
