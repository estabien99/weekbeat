import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../../core/game/track.ts';
import { JOURNEY_AREAS, type Journey } from '../../core/model/types.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { exerciseLibrary } from '../index.ts';
import { journeys } from './index.ts';

const files = Object.keys(import.meta.glob('./*.json')).map((f) => f.slice(2, -5));
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEYS = ['area', 'id', 'instrument', 'name', 'ruleIds', 'steps', 'summary'];

// Not a medical device, and no doses (as in exercises.test.ts).
const CLAIMS =
  /schmerz|pain|linder|reliev|heil|heal|therap|rehab|verletz|injur|krankheit|disease|abnehm|lose weight|fett|\bfat\b|kalorie|calorie|stoffwechsel|metabolism/i;
const DOSES = /\d+\s*(sek|sec|s\b|min|wiederhol|rep|mal\b|times|runde|round|satz|sets?\b)/i;

const texts = (j: Journey) => [j.name, j.summary, ...j.steps.map((s) => s.sound)];

describe('journey files', () => {
  it('are all loaded, each named after its id', () => {
    expect(journeys.map((j) => j.id).sort()).toEqual(files.sort());
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(journeys.map((j) => [j.id, j] as const))('%s is complete and uses known values', (_id, j) => {
    expect(j.id).toMatch(kebab);
    expect(Object.keys(j).sort()).toEqual(KEYS);
    expect(JOURNEY_AREAS).toContain(j.area);
    expect(INSTRUMENTS).toContain(j.instrument);
    expect(j.steps.length).toBeGreaterThanOrEqual(3);
    for (const t of texts(j)) for (const text of [t.de, t.en]) expect(text.trim()).not.toBe('');
  });

  it.each(journeys.map((j) => [j.id, j] as const))('%s has steps of its own, each a library exercise', (_id, j) => {
    for (const s of j.steps) {
      expect(s.id).toMatch(kebab);
      expect(
        exerciseLibrary.some((e) => e.id === s.exerciseId),
        s.exerciseId,
      ).toBe(true);
      if (s.goal.kind === 'practise') {
        // Different days, spread as the person likes: a small first number, never "every day".
        expect(Number.isInteger(s.goal.days) && s.goal.days >= 2 && s.goal.days <= 6).toBe(true);
      } else expect(s.goal).toEqual({ kind: 'beat' });
    }
    expect(new Set(j.steps.map((s) => s.id)).size).toBe(j.steps.length);
    expect(new Set(j.steps.map((s) => s.sound.de)).size).toBe(j.steps.length);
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
});
