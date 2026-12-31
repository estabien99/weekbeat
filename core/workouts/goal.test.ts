import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { musclesFor } from '../knowledge.ts';
import type { MuscleGroup } from '../model/types.ts';
import { buildWorkout, suggestWorkouts, type BuildOptions } from './build.ts';
import { goalCount, isForGoal } from './goal.ts';
import { WORKOUT_TEMPLATES } from './templates.ts';

const byId = (id: string) => WORKOUT_TEMPLATES.find((t) => t.id === id)!;
const build = (id: string, options: BuildOptions = {}, recent: string[][] = []) =>
  buildWorkout(byId(id), exerciseLibrary, knowledgeRules, recent, options);
const of = (ids: readonly string[]) => ids.map((id) => exerciseLibrary.find((e) => e.id === id)!);
const running = musclesFor('jogging', knowledgeRules);
const climbing = musclesFor('bouldering', knowledgeRules);

describe('exercises for the goal', () => {
  it('makes workouts differ by goal and keeps their length', () => {
    const plain = build('full-body').exerciseIds;
    for (const goal of [running, climbing]) {
      const ids = build('full-body', { goal }).exerciseIds;
      expect(ids).toHaveLength(plain.length);
      expect(ids).not.toEqual(plain);
      expect(goalCount(of(ids), goal)).toBe(3);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('still works every group the workout stands for, at least along the way', () => {
    for (const t of WORKOUT_TEMPLATES.filter((x) => x.slots.length > 0))
      for (const goal of [running, climbing, ['shoulders'] as MuscleGroup[]]) {
        const before = new Set(of(build(t.id).exerciseIds).flatMap((e) => e.primary));
        const after = new Set(of(build(t.id, { goal }).exerciseIds).flatMap((e) => [...e.primary, ...e.secondary]));
        for (const g of t.slots.filter((x) => before.has(x))) expect(after, `${t.id} ${g}`).toContain(g);
      }
  });

  it('leaves a workout for one part of the body alone when the goal needs another', () => {
    expect(build('upper-core', { goal: running })).toEqual(build('upper-core'));
    expect(build('legs-glutes', { goal: climbing })).toEqual(build('legs-glutes'));
  });

  it('takes turns between the exercises for the goal', () => {
    const first = build('full-body', { goal: running }).exerciseIds;
    const second = build('full-body', { goal: running }, [first]).exerciseIds;
    const legs = (ids: string[]) => of(ids).filter((e) => isForGoal(e, running));
    expect(legs(second).map((e) => e.id)).not.toEqual(legs(first).map((e) => e.id));
  });

  it('leaves out what the person keeps swapping', () => {
    const putOff = new Set(['good-morning']);
    expect(build('full-body', { goal: running, history: { putOff } }).exerciseIds).not.toContain('good-morning');
  });

  it('changes nothing in a workout against the clock', () => {
    expect(build('amrap', { goal: climbing, seed: 5 })).toEqual(build('amrap', { seed: 5 }));
  });

  it('gives beginners the easier form', () => {
    const ids = build('full-body', { level: 'beginner' }).exerciseIds;
    expect(ids).toContain('knee-push-up');
    expect(ids).not.toContain('push-up');
  });

  it('puts workouts with room for the goal first', () => {
    const [best] = suggestWorkouts({
      templates: WORKOUT_TEMPLATES,
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      worked: new Set(),
      goal: running,
    });
    expect(goalCount(of(best!.built.exerciseIds), running)).toBe(3);
  });
});
