import { activeEnrollment, coopPartners, pathProgress, refresherOf, type PathInput } from '../paths/progress.ts';
import type { Badge, Exercise, Id, Path, PathEnrollment, PracticeBlock, PracticeSet, Profile } from '../model/types.ts';

/**
 * Path awards (#107 G): badges and the week's quest, derived from the person's paths, blocks and sets. Nothing
 * is stored and no XP is paid for sets or steps: volume is never rewarded, only finishing a path and trying every
 * variant of an exercise.
 */
export interface PathAwardInput extends Omit<PathInput, 'enrollment' | 'path' | 'partners'> {
  enrollments: readonly PathEnrollment[];
  paths: readonly Path[];
  /** Everyone who may share a co-op enrollment with the person. */
  profiles: readonly Profile[];
  sets: readonly PracticeSet[];
  exercises: readonly Exercise[];
}

/** Variants a family needs before "tried them all" means something. */
const MIN_FAMILY = 3;

/**
 * Badges the paths unlock, never taken away: `path-finished:<pathId>` (every step met, on the day the last was) and
 * `variants-tried:<familyId>` (a set, test or block of every variant of an exercise family, on the day the last
 * one was first tried).
 */
export function pathBadges(input: PathAwardInput): Badge[] {
  const { profile, enrollments, paths, exercises } = input;
  const badges: Badge[] = [];
  const earn = (key: string, earnedAt: string) => {
    const existing = badges.find((b) => b.key === key);
    if (!existing) badges.push({ id: `${profile.id}:${key}`, profileId: profile.id, key, earnedAt });
    else if (earnedAt < existing.earnedAt) existing.earnedAt = earnedAt;
  };

  for (const enrollment of enrollments) {
    const path = paths.find((p) => p.id === enrollment.pathId);
    if (enrollment.profileId !== profile.id || !path) continue;
    const progress = pathProgress({
      ...input,
      enrollment,
      path,
      partners: coopPartners(enrollment, enrollments, input.profiles),
    });
    const doneOn = progress.steps.at(-1)?.doneOn;
    if (progress.finished && doneOn) earn(`path-finished:${path.id}`, doneOn);
  }

  // First use of each exercise: sets (micro sets and tests) and Übungsblöcke.
  const first = new Map<Id, string>();
  const use = (exerciseId: Id | undefined, at: string) => {
    if (exerciseId && (!first.has(exerciseId) || at < first.get(exerciseId)!)) first.set(exerciseId, at);
  };
  for (const s of input.sets) if (s.profileId === profile.id) use(s.exerciseId, s.at);
  for (const b of input.blocks as readonly PracticeBlock[])
    if (b.profileId === profile.id) use(b.exerciseId, b.startOn);
  for (const familyId of new Set(exercises.flatMap((e) => (e.variantOf ? [e.variantOf] : [])))) {
    const members = exercises.filter((e) => e.id === familyId || e.variantOf === familyId);
    if (members.length < MIN_FAMILY || !members.every((m) => first.has(m.id))) continue;
    earn(
      `variants-tried:${familyId}`,
      members
        .map((m) => first.get(m.id)!)
        .sort()
        .at(-1)!,
    );
  }
  return badges.sort((a, b) => a.earnedAt.localeCompare(b.earnedAt));
}

/** The step a person works on now: the week's quest from their paths (one long, one micro). */
export interface PathQuest {
  pathId: Id;
  stepId: Id;
  /** 1-based position of the step; `refresher`: the step that came back after a finished path. */
  index: number;
  total: number;
  refresher: boolean;
  /** Weekly goals (`days`, `minutes`, `micro`): this week's amount toward the target and the weeks asked for. */
  thisWeek?: { done: number; target: number };
  weeksMet?: number;
  weeks?: number;
}

/**
 * The current step of each active path as a quest, long path first. A started refresher is a quest until it is
 * met again; an offered one is not (the person starts it). Quests carry no points: they only point at the step.
 */
export function pathQuests(input: PathAwardInput): PathQuest[] {
  const { profile, enrollments, paths } = input;
  const kindOf = (id: Id) => paths.find((p) => p.id === id)?.kind;
  const quests: PathQuest[] = [];
  for (const kind of ['long', 'plan', 'micro'] as const) {
    const enrollment = activeEnrollment(enrollments, profile.id, kindOf, kind);
    const path = enrollment && paths.find((p) => p.id === enrollment.pathId);
    if (!enrollment || !path) continue;
    const pathInput: PathInput = {
      ...input,
      enrollment,
      path,
      partners: coopPartners(enrollment, enrollments, input.profiles),
    };
    const progress = pathProgress(pathInput);
    const quest = (
      step: (typeof path.steps)[number],
      index: number,
      refresher: boolean,
      p?: (typeof progress.steps)[number],
    ) => {
      const weekly = step.goal.kind === 'days' || step.goal.kind === 'minutes' || step.goal.kind === 'micro';
      quests.push({
        pathId: path.id,
        stepId: step.id,
        index,
        total: path.steps.length,
        refresher,
        ...(weekly && p?.thisWeek ? { thisWeek: p.thisWeek } : {}),
        ...(weekly && p
          ? { weeksMet: p.weeksMet ?? 0, weeks: 'weeks' in step.goal ? step.goal.weeks : undefined }
          : {}),
      });
    };
    if (progress.current !== undefined) {
      const sp = progress.steps[progress.current]!;
      quest(sp.step, progress.current + 1, false, sp);
    } else {
      const refresher = refresherOf(pathInput, progress);
      if (refresher?.progress && refresher.progress.state !== 'done') {
        quest(refresher.step, path.steps.indexOf(refresher.step) + 1, true, refresher.progress);
      }
    }
  }
  return quests;
}
