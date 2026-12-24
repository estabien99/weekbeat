import { journeyProgress } from '../game/journeys.ts';
import { pathById } from '../paths/catalogue.ts';
import { pathProgress } from '../paths/progress.ts';
import type {
  Exercise,
  Id,
  IsoDate,
  Journey,
  JourneyRun,
  PathEnrollment,
  PracticeBlock,
  PracticeSet,
  Profile,
} from './types.ts';

/**
 * The push-up path became part of the push-up journey (#177). Fixed history for old data: the path, its place on the
 * journey as it was on 24.12.2026 and the exercise links it counted with.
 */
const PATH_ID: Id = 'push-up-skill';
const JOURNEY_ID: Id = 'push-up';
/** Per number of path steps met, the journey steps that are behind the person then. */
const BEHIND: readonly Id[][] = [
  ['incline-push-up'],
  ['knee-push-up'],
  ['push-up', 'close-grip-push-up'],
  ['decline-push-up'],
];
/** From here on the next step lies on this direction after the fork. */
const BRANCH = { from: 2, id: 'power' };
const LINKS = [
  { id: 'incline-push-up' },
  { id: 'knee-push-up', harderId: 'push-up' },
  { id: 'push-up', harderId: 'decline-push-up' },
  { id: 'close-grip-push-up' },
  { id: 'decline-push-up' },
] as Exercise[];

export interface PushUpPathData {
  profiles: readonly Profile[];
  enrollments: readonly PathEnrollment[];
  runs: readonly JourneyRun[];
  blocks: readonly PracticeBlock[];
  sets: readonly PracticeSet[];
}

/**
 * What changes when everyone's push-up path moves into the journey: active walks end on `today` (their dates and
 * badge stay), and the journey stands at least where the path stood. What was open stays open. Steps the journey can
 * tell from the person's own tests stay derived, so their story is kept; the rest is marked as known.
 */
export function movePushUpPath(data: PushUpPathData, today: IsoDate): Pick<PushUpPathData, 'enrollments' | 'runs'> {
  const path = pathById(PATH_ID)!;
  const walks = data.enrollments.filter((e) => e.pathId === PATH_ID);
  const runs = data.profiles.flatMap((profile): JourneyRun[] => {
    const own = walks.filter((e) => e.profileId === profile.id);
    const met = Math.max(
      0,
      ...own.map(
        (enrollment) =>
          pathProgress({
            enrollment,
            path,
            profile,
            logs: [],
            catalogue: [],
            blocks: data.blocks,
            rules: [],
            today,
            exercises: LINKS,
          }).steps.filter((s) => s.state === 'done').length,
      ),
    );
    if (met === 0 && !own.some((e) => !e.endedOn)) return [];
    const old = data.runs.find((r) => r.profileId === profile.id && r.journeyId === JOURNEY_ID);
    const run: JourneyRun = old ?? {
      id: `push-up-path:${profile.id}`,
      profileId: profile.id,
      journeyId: JOURNEY_ID,
      startedOn: own.map((e) => e.startedOn).sort()[0]!,
    };
    const behind = BEHIND.slice(0, met + 1).flat();
    const known = [...(run.knownStepIds ?? [])];
    for (const id of behind) {
      const steps = behind.map((exerciseId) => ({ id: exerciseId, exerciseId, goal: { kind: 'beat' } }));
      const progress = journeyProgress({
        journey: { id: JOURNEY_ID, steps } as unknown as Journey,
        run: { ...run, knownStepIds: known },
        sets: data.sets,
        blocks: data.blocks,
        exercises: LINKS,
      });
      if (progress.steps.find((s) => s.step.id === id)?.state !== 'done') known.push(id);
    }
    const branchId = run.branchId ?? (met >= BRANCH.from ? BRANCH.id : undefined);
    return [{ ...run, knownStepIds: known, ...(branchId ? { branchId } : {}) }];
  });
  return {
    enrollments: walks
      .filter((e) => !e.endedOn)
      .map((e) => ({ ...e, endedOn: e.startedOn > today ? e.startedOn : today })),
    runs,
  };
}
