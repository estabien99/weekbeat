import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { newOwnExercise } from '../model/exercises.ts';
import { EQUIPMENT, MUSCLE_GROUPS, type WorkoutTemplate } from '../model/types.ts';
import { buildWorkout, usableExercises } from './build.ts';
import { WORKOUT_TEMPLATES } from './templates.ts';

const byId = (id: string) => WORKOUT_TEMPLATES.find((t) => t.id === id)!;
const now = new Date('2026-11-30T10:00:00');

describe('workout templates', () => {
  it('have unique ids, names in both languages and valid fields', () => {
    expect(new Set(WORKOUT_TEMPLATES.map((t) => t.id)).size).toBe(WORKOUT_TEMPLATES.length);
    const catalogue = new Set(activityCatalogue.map((a) => a.id));
    for (const t of WORKOUT_TEMPLATES) {
      expect(t.name.de && t.name.en).toBeTruthy();
      expect(catalogue).toContain(t.activityTypeId);
      for (const g of t.slots) expect(MUSCLE_GROUPS).toContain(g);
      for (const q of t.equipment) expect(EQUIPMENT).toContain(q);
    }
  });

  it('each build a workout from the library', () => {
    for (const t of WORKOUT_TEMPLATES)
      expect(buildWorkout(t, exerciseLibrary, knowledgeRules).exerciseIds.length).toBeGreaterThan(2);
  });
});

describe('buildWorkout', () => {
  it('fills the core round slot by slot, most focused exercise first', () => {
    expect(buildWorkout(byId('core-round'), exerciseLibrary, knowledgeRules)).toEqual({
      templateId: 'core-round',
      exerciseIds: ['bicycle-crunch', 'bird-dog', 'superman', 'glute-bridge', 'reverse-crunch'],
      missing: ['obliques', 'lowerBack'],
    });
  });

  it('works every major group the library has an exercise for in the full-body workout', () => {
    const w = buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules);
    expect(w.exerciseIds).toEqual([
      'lunge',
      'glute-bridge',
      'push-up',
      'superman',
      'plank-shoulder-taps',
      'chair-dip',
      'bicycle-crunch',
    ]);
    expect(w.missing).toEqual(['hamstrings', 'obliques', 'calves']);
  });

  it('is deterministic and independent of input order', () => {
    const t = byId('full-body');
    expect(buildWorkout(t, [...exerciseLibrary].reverse(), knowledgeRules)).toEqual(
      buildWorkout(t, exerciseLibrary, knowledgeRules),
    );
  });

  it('never uses an exercise twice', () => {
    for (const t of WORKOUT_TEMPLATES) {
      const ids = buildWorkout(t, exerciseLibrary, knowledgeRules).exerciseIds;
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('is empty without a sourced dose', () => {
    expect(buildWorkout(byId('core-round'), exerciseLibrary, [])).toEqual({
      templateId: 'core-round',
      exerciseIds: [],
      missing: ['abs', 'obliques', 'lowerBack', 'upperBack', 'glutes'],
    });
  });

  it('uses own exercises that fit, e.g. one for the lower back', () => {
    const own = newOwnExercise(
      { name: 'Good morning', category: 'strength', primary: ['lowerBack', 'hamstrings'], equipment: ['none'] },
      now,
      undefined,
      'own-good-morning',
    );
    const w = buildWorkout(byId('core-round'), [...exerciseLibrary, own], knowledgeRules);
    expect(w.exerciseIds).toContain('own-good-morning');
    expect(w.missing).toEqual(['obliques']);
  });
});

describe('usableExercises', () => {
  const t: WorkoutTemplate = {
    id: 't',
    name: { de: 't', en: 't' },
    slots: ['abs'],
    categories: ['core', 'strength'],
    equipment: [],
    activityTypeId: 'bodyweight-moderate',
  };
  const ids = usableExercises(t, exerciseLibrary, knowledgeRules).map((e) => e.id);

  it('leaves out holds, which have no sourced dose yet', () => {
    for (const id of ['plank', 'side-plank', 'hollow-hold', 'wall-sit', 'high-plank']) expect(ids).not.toContain(id);
  });

  it('leaves out equipment the template does not allow', () => {
    expect(ids).not.toContain('chair-dip');
    expect(ids).not.toContain('superman'); // needs a mat
  });

  it('offers the main exercise, not its easier variant', () => {
    expect(ids).toContain('push-up');
    expect(ids).not.toContain('knee-push-up');
  });

  it('offers the main exercise, not its harder or same-level variants', () => {
    for (const id of ['wide-push-up', 'close-grip-push-up', 'three-point-push-up']) expect(ids).not.toContain(id);
    const chair = usableExercises({ ...t, equipment: ['chair'] }, exerciseLibrary, knowledgeRules).map((e) => e.id);
    expect(chair).toContain('push-up');
    expect(chair).not.toContain('decline-push-up');
  });

  it('leaves out steps that belong to a journey only (#139)', () => {
    for (const id of ['pike-push-up', 'plank-reach']) expect(ids).not.toContain(id);
  });

  it('leaves out categories without a dose rule', () => {
    expect(usableExercises({ ...t, categories: ['mobility'] }, exerciseLibrary, knowledgeRules)).toEqual([]);
  });
});
