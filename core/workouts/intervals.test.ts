import { expect, it } from 'vitest';
import { knowledgeRules } from '../../knowledge/index.ts';
import { runAt, runPhases, walkRunOf } from './intervals.ts';
import { WALK_RUN, WORKOUT_TEMPLATES, workoutTemplate } from './templates.ts';

it('runs and walks in turn, with walking before and after (#354)', () => {
  const data = walkRunOf(WALK_RUN, knowledgeRules)!;
  const run = runAt(data, { week: 4, turn: 2 });
  expect(runPhases(data, run).map((p) => [p.kind, p.seconds / 60])).toEqual([
    ['warmUp', 5],
    ['run', 5],
    ['walk', 2],
    ['run', 5],
    ['walk', 2],
    ['run', 5],
    ['coolDown', 5],
  ]);
  // The last week has no breaks in two of its runs, and nothing comes after it.
  expect(runAt(data, { week: 9, turn: 1 })).toEqual({ runMin: 30, walkMin: 0, times: 1 });
  expect(walkRunOf(WORKOUT_TEMPLATES[0]!, knowledgeRules)).toBeUndefined();
});

it('is known by its id but never among the workouts to choose from (#354)', () => {
  expect(workoutTemplate('walk-run')).toBe(WALK_RUN);
  expect(WORKOUT_TEMPLATES).not.toContain(WALK_RUN);
});
