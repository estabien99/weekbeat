import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../../core/game/track.ts';
import { PATHS } from '../../core/paths/catalogue.ts';
import { JOURNEY_AREAS, type Journey } from '../../core/model/types.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { exerciseLibrary } from '../index.ts';
import { journeys } from './index.ts';

const files = Object.keys(import.meta.glob('./*.json')).map((f) => f.slice(2, -5));
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEYS = ['area', 'finds', 'id', 'instrument', 'name', 'ruleIds', 'steps', 'summary'];

// Not a medical device, and no doses (as in exercises.test.ts).
const CLAIMS =
  /schmerz|pain|linder|reliev|heil|heal|therap|rehab|verletz|injur|krankheit|disease|abnehm|lose weight|fett|\bfat\b|kalorie|calorie|stoffwechsel|metabolism/i;
const DOSES = /\d+\s*(sek|sec|s\b|min|wiederhol|rep|mal\b|times|runde|round|satz|sets?\b)/i;

const inWater = (j: Journey) =>
  j.steps.every((s) => exerciseLibrary.find((e) => e.id === s.exerciseId)?.equipment.includes('pool'));
const branches = (j: Journey) => j.fork?.branches ?? [];
const allSteps = (j: Journey) => [...j.steps, ...branches(j).flatMap((b) => b.steps)];
const texts = (j: Journey) => [
  j.name,
  j.summary,
  ...branches(j).flatMap((b) => [b.name, b.summary]),
  ...allSteps(j).map((s) => s.sound),
];

describe('journey files', () => {
  it('are all loaded, each named after its id', () => {
    expect(journeys.map((j) => j.id).sort()).toEqual(files.sort());
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(journeys.map((j) => [j.id, j] as const))('%s is complete and uses known values', (_id, j) => {
    expect(j.id).toMatch(kebab);
    expect(
      Object.keys(j)
        .filter((k) => k !== 'fork')
        .sort(),
    ).toEqual(KEYS);
    expect(JOURNEY_AREAS).toContain(j.area);
    expect(INSTRUMENTS).toContain(j.instrument);
    expect(allSteps(j).length).toBeGreaterThanOrEqual(3);
    for (const t of texts(j)) for (const text of [t.de, t.en]) expect(text.trim()).not.toBe('');
  });

  it.each(journeys.map((j) => [j.id, j] as const))('%s has steps of its own, each a library exercise', (_id, j) => {
    for (const s of allSteps(j)) {
      expect(s.id).toMatch(kebab);
      expect(
        exerciseLibrary.some((e) => e.id === s.exerciseId),
        s.exerciseId,
      ).toBe(true);
      if (s.goal.kind === 'practise') {
        // Different days, spread as the person likes: a small first number, never "every day".
        // Swimming a distance once is enough.
        const least = inWater(j) ? 1 : 2;
        expect(Number.isInteger(s.goal.days) && s.goal.days >= least && s.goal.days <= 6).toBe(true);
      } else expect(s.goal).toEqual({ kind: 'beat' });
    }
    expect(new Set(allSteps(j).map((s) => s.id)).size).toBe(allSteps(j).length);
    expect(new Set(allSteps(j).map((s) => s.sound.de)).size).toBe(allSteps(j).length);
  });

  it.each(journeys.map((j) => [j.id, j] as const))('%s names its rules, claims nothing and sets no dose', (_id, j) => {
    expect(j.ruleIds.length).toBeGreaterThan(0);
    for (const id of j.ruleIds)
      expect(
        knowledgeRules.some((r) => r.id === id),
        id,
      ).toBe(true);
    for (const t of texts(j)) {
      for (const text of [t.de, t.en]) {
        expect(text).not.toMatch(CLAIMS);
        expect(text).not.toMatch(DOSES);
      }
    }
  });

  it.each(journeys.map((j) => [j.id, j] as const))(
    '%s hides an exercise beside its way and another journey',
    (_id, j) => {
      const { unit, exerciseId, journeyId } = j.finds;
      expect(allSteps(j).map((s) => s.exerciseId)).not.toContain(exerciseId);
      const found = exerciseLibrary.find((e) => e.id === exerciseId);
      expect(found).toBeDefined();
      // Nothing the journey itself did not ask for: no equipment that would have to be bought.
      expect(['none', 'wall', 'mat']).toContain(found!.equipment[0]);
      expect(journeys.some((x) => x.id === journeyId)).toBe(true);
      expect(journeyId).not.toBe(j.id);
      // The unit fits what the steps ask people to do.
      const steps = allSteps(j).map((s) => exerciseLibrary.find((e) => e.id === s.exerciseId)!);
      if (unit === 'days') expect(j.area === 'mobility' || inWater(j)).toBe(true);
      else
        expect(steps.filter((e) => !!e.hold === (unit === 'seconds')).length * 2).toBeGreaterThanOrEqual(steps.length);
    },
  );

  const forks = journeys.filter((j) => j.fork);
  it.each(forks.map((j) => [j.id, j] as const))('%s forks on a weekly step of a path', (_id, j) => {
    const { rhythm, branches } = j.fork!;
    const step = PATHS.find((p) => p.id === rhythm.pathId)?.steps.find((s) => s.id === rhythm.stepId);
    expect(step?.goal).toHaveProperty('weeks');
    expect(j.steps.length).toBeGreaterThanOrEqual(2);
    expect(branches.length).toBeGreaterThanOrEqual(2);
    expect(new Set(branches.map((b) => b.id)).size).toBe(branches.length);
    for (const b of branches) {
      expect(b.id).toMatch(kebab);
      expect(b.steps.length).toBeGreaterThanOrEqual(2);
    }
  });
});
