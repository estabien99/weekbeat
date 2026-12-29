import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  EXERCISE_LICENCES,
  MUSCLE_GROUPS,
  type Exercise,
} from '../core/model/types.ts';
import { exerciseLibrary } from './index.ts';

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const today = Date.now();
const ids = new Set(exerciseLibrary.map((e) => e.id));

// Not a medical device (CLAUDE.md): no claims about pain, illness, injury, weight or therapy, and no doses.
const CLAIMS =
  /schmerz|pain|linder|reliev|heil|heal|therap|rehab|verletz|injur|krankheit|disease|abnehm|lose weight|fett|\bfat\b|kalorie|calorie|stoffwechsel|metabolism/i;
const DOSES = /\d+\s*(sek|sec|s\b|min|wiederhol|rep|mal\b|times|runde|round|satz|sets?\b)/i;

const texts = (e: Exercise) => [e.name.de, e.name.en, ...e.steps.de, ...e.steps.en];

describe('exercise library', () => {
  it('has unique, kebab-case ids', () => {
    expect(ids.size).toBe(exerciseLibrary.length);
    for (const e of exerciseLibrary) expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('starts with bodyweight, core and mobility', () => {
    for (const c of ['core', 'strength', 'mobility'] as const) {
      expect(exerciseLibrary.filter((e) => e.category === c).length).toBeGreaterThanOrEqual(5);
    }
  });

  it('has entries for resistance band, kettlebell and dumbbell (#105)', () => {
    for (const q of ['band', 'kettlebell', 'dumbbell'] as const) {
      expect(exerciseLibrary.filter((e) => e.equipment.includes(q)).length).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s is attributed and licensed', (_id, e) => {
    const s = e.source;
    if (s.kind === 'weekbeat') {
      // Written by us: what we read is named, and it says so in the app.
      expect(s.licence).toBe('CC-BY-SA-4.0');
      expect(s.basedOn.length).toBeGreaterThan(0);
      for (const b of s.basedOn) {
        expect(b.title.trim()).not.toBe('');
        expect(b.url).toMatch(/^https:\/\//);
      }
      return;
    }
    expect(s.kind).toBe('wger');
    if (s.kind !== 'wger') return;
    expect(s.uuid).toMatch(uuid);
    expect(s.url).toBe(`https://wger.de/en/exercise/${s.wgerId}/view/`);
    expect(EXERCISE_LICENCES).toContain(s.licence);
    expect(s.authors.length).toBeGreaterThan(0);
    for (const a of s.authors) expect(a.trim()).not.toBe('');
    expect(['adapted', 'verbatim']).toContain(s.changes);
    expect(s.retrieved).toMatch(isoDate);
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s is complete in German and English', (_id, e) => {
    expect(e.name.de.trim()).not.toBe('');
    expect(e.name.en.trim()).not.toBe('');
    expect(e.steps.de.length).toBeGreaterThan(0);
    expect(e.steps.de.length).toBe(e.steps.en.length);
    for (const step of [...e.steps.de, ...e.steps.en]) expect(step.trim()).not.toBe('');
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s uses the shared vocabularies', (_id, e) => {
    expect(EXERCISE_CATEGORIES).toContain(e.category);
    for (const m of [...e.primary, ...e.secondary]) expect(MUSCLE_GROUPS).toContain(m);
    for (const m of e.secondary) expect(e.primary).not.toContain(m);
    expect(e.equipment.length).toBeGreaterThan(0);
    for (const q of e.equipment) expect(EQUIPMENT).toContain(q);
    if (e.sides) expect(['each', 'alternating']).toContain(e.sides);
  });

  it('keeps what is practised in the water out of workouts', () => {
    const water = exerciseLibrary.filter((e) => e.equipment.includes('pool'));
    expect(water).toHaveLength(8);
    for (const e of water) expect(e).toMatchObject({ journeyOnly: true, category: 'cardio', equipment: ['pool'] });
  });

  it('marks the exercises held in one position as holds', () => {
    const holds = exerciseLibrary.filter((e) => e.hold).map((e) => e.id);
    expect(holds.sort()).toEqual([
      'active-hang',
      'bar-support',
      'bridge-hold',
      'cat-plank',
      'chin-over-bar-hold',
      'chin-up-hold',
      'handstand',
      'high-plank',
      'hollow-hold',
      'l-sit',
      'l-sit-feet-down',
      'one-leg-stand-eyes-closed',
      'pike-hold',
      'plank',
      'side-plank',
      'straddle-l-sit',
      'supported-deep-squat',
      'towel-hang',
      'tuck-l-sit',
      'wall-handstand',
      'wall-sit',
    ]);
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s links only to existing variants', (_id, e) => {
    for (const v of [e.easierId, e.harderId, e.variantOf]) {
      if (v === undefined) continue;
      expect(ids.has(v)).toBe(true);
      expect(v).not.toBe(e.id);
    }
  });

  it('links variants to a main exercise that is no variant itself, with the whole family marked', () => {
    for (const e of exerciseLibrary.filter((x) => x.variantOf)) {
      expect(exerciseLibrary.find((x) => x.id === e.variantOf)?.variantOf).toBeUndefined();
      // Easier and harder steps of a variant stay in the same family.
      for (const v of [e.easierId, e.harderId]) {
        const linked = exerciseLibrary.find((x) => x.id === v);
        if (linked) expect(linked.variantOf ?? linked.id).toBe(e.variantOf);
      }
    }
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s makes no health claims and sets no dose', (_id, e) => {
    for (const t of texts(e)) {
      expect(t).not.toMatch(CLAIMS);
      expect(t).not.toMatch(DOSES);
    }
  });

  it.each(exerciseLibrary.map((e) => [e.id, e] as const))('%s has a review date', (_id, e) => {
    const reviewed = e.lastReviewed ?? '';
    expect(reviewed).toMatch(isoDate);
    expect(new Date(reviewed).getTime()).toBeLessThanOrEqual(today);
    if (e.source.kind === 'wger') expect(e.source.retrieved <= reviewed).toBe(true);
  });
});
