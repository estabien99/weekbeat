import type { WorkoutTemplate } from '../model/types.ts';

/**
 * Built-in workouts (issue #64). A template names only what a workout should cover; the exercises come from the
 * library (and the person's own or imported ones) when it is planned, and the dose from `dose` rules in knowledge/.
 * No numbers here: a workout has one exercise per slot it can fill.
 *
 * Equipment: everyday things most homes have (a mat or towel, a wall, a stable chair).
 */
const HOME = ['mat', 'wall', 'chair'] as const;

export const WORKOUT_TEMPLATES: readonly WorkoutTemplate[] = [
  {
    id: 'core-round',
    name: { de: 'Rumpf-Runde', en: 'Core round' },
    slots: ['abs', 'obliques', 'lowerBack', 'abs', 'upperBack', 'glutes', 'abs'],
    categories: ['core', 'strength'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
  {
    id: 'full-body',
    name: { de: 'Ganzkörper-Kraft', en: 'Full-body strength' },
    // WHO: muscle strengthening "that involve[s] all major muscle groups" (who-weekly-targets-adults).
    slots: ['quads', 'glutes', 'hamstrings', 'chest', 'upperBack', 'shoulders', 'arms', 'abs', 'obliques', 'calves'],
    categories: ['strength', 'core'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
  {
    id: 'upper-core',
    name: { de: 'Oberkörper und Rumpf', en: 'Upper body and core' },
    slots: ['chest', 'upperBack', 'shoulders', 'arms', 'abs', 'obliques', 'lowerBack', 'abs'],
    categories: ['strength', 'core'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
];
