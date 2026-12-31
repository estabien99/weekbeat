import { describe, expect, it } from 'vitest';
import { WORKOUT_TEMPLATES, type PlannedSession, type WorkoutSet } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import i18n from './i18n/index.ts';
import { gearFor, hasIdeas, pageLinkKey, sessionMeans, templatesFor } from './workout.ts';
import { numbersText } from './workoutNumbers.ts';

const session = (activityTypeId: string, more: Partial<PlannedSession> = {}) =>
  ({
    id: 's',
    profileId: 'p',
    start: '2026-12-01T18:00',
    activityTypeId,
    status: 'accepted',
    ...more,
  }) as PlannedSession;

describe('sessions with ideas for exercises', () => {
  it('are in the catalogue and get workouts that exist', () => {
    for (const id of ['weight-training', 'kettlebell', 'yoga', 'power-yoga', 'stretching', 'pilates']) {
      expect(hasIdeas(id)).toBe(true);
      expect(activityCatalogue.some((a) => a.id === id)).toBe(true);
      expect(templatesFor(id, WORKOUT_TEMPLATES).length).toBeGreaterThan(0);
    }
    expect(templatesFor('bodyweight-moderate', WORKOUT_TEMPLATES).some((t) => t.stretches)).toBe(false);
  });

  it('stay as they are at a studio, except for lifting', () => {
    expect(sessionMeans(session('yoga'))).toBe('free');
    expect(sessionMeans(session('yoga'), 'home')).toBe('free');
    expect(sessionMeans(session('yoga'), 'partner')).toBeUndefined();
    expect(sessionMeans(session('weight-training'), 'partner')).toBe('free');
    expect(sessionMeans(session('jogging'))).toBeUndefined();
    expect(pageLinkKey(session('yoga', { booking: { name: 'Flow' } } as Partial<PlannedSession>))).toBeUndefined();
  });

  it('have their weights to hand', () => {
    expect(gearFor('kettlebell', undefined, [])).toEqual(['kettlebell']);
    expect(gearFor('weight-training', 'partner', [])).toContain('dumbbell');
    expect(gearFor('weight-training', 'home', ['band'])).toEqual(['band']);
  });
});

describe('numbersText', () => {
  const sets = (...list: Partial<WorkoutSet>[]) => list as WorkoutSet[];
  it('names the weight once when it stays the same', () => {
    const t = i18n.getFixedT('de');
    expect(numbersText(t, sets({ reps: 10 }, { reps: 8 }))).toBe('10, 8 Wdh.');
    expect(numbersText(t, sets({ reps: 10, kg: 12 }, { reps: 8, kg: 12 }))).toBe('10, 8 Wdh. × 12 kg');
    expect(numbersText(t, sets({ reps: 10, kg: 12 }, { reps: 8, kg: 14 }))).toBe('10 × 12 kg, 8 × 14 kg');
  });
});
