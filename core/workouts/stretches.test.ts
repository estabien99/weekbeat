import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { stretchDose } from '../knowledge.ts';
import type { PlannedSession } from '../model/types.ts';
import { buildWorkout, suggestWorkouts } from './build.ts';
import { tiredFor } from './history.ts';
import { WORKOUT_TEMPLATES, isStretching } from './templates.ts';

const round = WORKOUT_TEMPLATES.find((t) => t.stretches)!;
const { moves, holds, count, ruleId } = round.stretches!;
const build = (recent: string[][] = [], seed?: number) =>
  buildWorkout(round, exerciseLibrary, knowledgeRules, recent, { ...(seed ? { seed } : {}) }).exerciseIds;

describe('a round of stretches', () => {
  it('has known exercises, starts with moves and ends with holds', () => {
    const known = new Set(exerciseLibrary.map((e) => e.id));
    for (const id of [...moves, ...holds]) expect(known).toContain(id);
    for (const ids of [build(), build([], 7)]) {
      expect(ids).toHaveLength(count);
      expect(moves).toContain(ids[0]);
      expect(holds).toContain(ids.at(-1));
    }
  });

  it('takes turns and is empty without its sourced times', () => {
    const first = build();
    expect(build([first])).not.toEqual(first);
    expect(stretchDose(ruleId, knowledgeRules)?.holdSeconds).toEqual({ min: 30, max: 120 });
    expect(buildWorkout(round, exerciseLibrary, []).exerciseIds).toEqual([]);
  });

  it('comes first where the session asks for it', () => {
    const core = WORKOUT_TEMPLATES.find((t) => t.id === 'core-round')!;
    const lib = { exercises: exerciseLibrary, rules: knowledgeRules, worked: new Set<never>() };
    const order = suggestWorkouts({ ...lib, templates: [round, core], inOrder: true });
    expect(order.map((s) => s.template.id)).toEqual(['mobility-round', 'core-round']);
    expect(order[0]!.fresh).toEqual([]);
  });

  it('tires no muscle group', () => {
    const session = {
      id: 's',
      profileId: 'p',
      start: '2026-12-01T18:00',
      activityTypeId: 'yoga',
      status: 'done',
      workout: { templateId: round.id, exerciseIds: build() },
    } as unknown as PlannedSession;
    const lib = { exercises: exerciseLibrary, catalogue: activityCatalogue, rules: knowledgeRules };
    expect(isStretching(session.workout!)).toBe(true);
    expect(tiredFor({ profileId: 'p', start: '2026-12-02T18:00' }, [session], [], lib).size).toBe(0);
  });
});
