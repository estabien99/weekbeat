import { describe, expect, it } from 'vitest';
import pushUp from '../../exercises/journeys/push-up.json' with { type: 'json' };
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeyProgress } from '../game/journeys.ts';
import { profile } from '../planner/fixtures.ts';
import { movePushUpPath, type PushUpPathData } from './pushUpPath.ts';
import type { Journey, JourneyRun, PathEnrollment, PracticeBlock } from './types.ts';

const journey = pushUp as unknown as Journey;
const TODAY = '2026-12-24';
const walk = (over: Partial<PathEnrollment> = {}): PathEnrollment => ({
  id: 'e',
  profileId: 'p-a',
  pathId: 'push-up-skill',
  startedOn: '2026-10-05',
  ...over,
});
/** A block whose retest beats its start test (or not). */
const block = (exerciseId: string, startOn: string, retestOn: string, reps = [8, 12]): PracticeBlock =>
  ({
    id: `${exerciseId}${startOn}`,
    profileId: 'p-a',
    exerciseId,
    startOn,
    test: { on: startOn, reps: reps[0] },
    retest: { on: retestOn, reps: reps[1] },
  }) as PracticeBlock;
const knee = block('knee-push-up', '2026-10-05', '2026-10-26');
const full = block('push-up', '2026-10-27', '2026-11-16');
const decline = block('decline-push-up', '2026-11-17', '2026-12-07');
const move = (over: Partial<PushUpPathData> = {}) => {
  const data: PushUpPathData = {
    profiles: [profile()],
    enrollments: [walk()],
    runs: [],
    blocks: [],
    sets: [],
    ...over,
  };
  const moved = movePushUpPath(data, TODAY);
  const run = moved.runs[0];
  const progress =
    run && journeyProgress({ journey, run, sets: data.sets, blocks: data.blocks, exercises: exerciseLibrary });
  return { ...moved, run, progress, now: progress?.steps.find((s) => s.state === 'now')?.step.id };
};

describe('the push-up path moves into the push-up journey (#177)', () => {
  it('leaves people without the path alone', () => {
    const none = move({ enrollments: [walk({ pathId: 'strength-basics' })] });
    expect(none.enrollments).toEqual([]);
    expect(none.runs).toEqual([]);
    expect(move({ enrollments: [walk({ endedOn: '2026-10-06' })] }).runs).toEqual([]);
  });

  it('ends the walk today and starts the journey where the path stood', () => {
    const start = move();
    expect(start.enrollments).toEqual([walk({ endedOn: TODAY })]);
    expect(start.run).toMatchObject({ profileId: 'p-a', journeyId: 'push-up', startedOn: '2026-10-05' });
    expect(start.now).toBe('knee-push-up');
    expect(move({ blocks: [knee] }).now).toBe('push-up');
    expect(move({ blocks: [knee, full] }).now).toBe('decline-push-up');
    const all = move({ blocks: [knee, full, decline] });
    expect(all.now).toBe('three-point-push-up');
    expect(all.progress!.branch?.id).toBe('power');
  });

  it('keeps the own tests as the story and only marks as known what they do not show', () => {
    const { run, progress } = move({ blocks: [knee, full] });
    expect(run!.knownStepIds).toEqual(['incline-push-up', 'close-grip-push-up']);
    expect(progress!.steps[1]).toMatchObject({ state: 'done', doneOn: '2026-10-26', beat: { to: { value: 12 } } });
  });

  it('counts a step met with a harder variant, and what was met on a walk that ended', () => {
    // On the path a harder variant also met the knee push-up; the journey counts it for the push-up itself too.
    const harder = move({ blocks: [block('push-up', '2026-10-05', '2026-10-26')] });
    expect(harder.run!.knownStepIds).toEqual(['incline-push-up', 'knee-push-up']);
    expect(harder.progress!.atFork).toBe(true);
    const left = move({ enrollments: [walk({ endedOn: '2026-11-01' })], blocks: [knee] });
    expect(left.enrollments).toEqual([]);
    expect(left.now).toBe('push-up');
  });

  it('counts an old better test, which the journey alone would ask to beat', () => {
    const before = block('knee-push-up', '2026-09-01', '2026-09-20', [20, 30]);
    expect(move({ blocks: [before, knee] }).now).toBe('push-up');
  });

  it('never takes anything from a journey that already runs', () => {
    const run: JourneyRun = {
      id: 'r',
      profileId: 'p-a',
      journeyId: 'push-up',
      startedOn: '2026-12-01',
      knownStepIds: ['incline-push-up', 'knee-push-up', 'push-up', 'pike-hold'],
      branchId: 'handstand',
    };
    const moved = move({ runs: [run], blocks: [knee] });
    expect(moved.run).toEqual(run);
    expect(moved.now).toBe('pike-push-up');
  });
});
