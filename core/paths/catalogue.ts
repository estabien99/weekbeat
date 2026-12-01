import type { Path } from '../model/types.ts';

/**
 * Paths that ship with the app (#66). Every step names the knowledge rules it is built on (catalogue.test.ts
 * checks they exist); a step's numbers come from those rules or are smaller first steps toward them
 * (`who-start-small`). "Beweglich bleiben" waits for a sourced stretch/hold dose (knowledge/SOURCES.md).
 */
export const PATHS: readonly Path[] = [
  {
    id: 'strength-basics',
    name: { de: 'Kraft-Grundlagen', en: 'Strength basics' },
    summary: {
      de: 'Von einem Krafttag zu zwei Krafttagen in der Woche, wie es die WHO empfiehlt.',
      en: 'From one strength day to two strength days a week, as the WHO recommends.',
    },
    steps: [
      {
        id: 'first-strength-day',
        title: { de: 'Erste Kraft-Woche', en: 'First strength week' },
        goal: { kind: 'days', categories: ['strength'], days: 1, weeks: 1 },
        ruleIds: ['who-start-small', 'acsm-bodyweight-counts'],
      },
      {
        id: 'first-block',
        title: { de: 'Ein Übungsblock', en: 'One practice block' },
        goal: { kind: 'block' },
        ruleIds: ['acsm-sets-per-exercise', 'acsm-effort-reps-in-reserve'],
      },
      {
        id: 'two-strength-days',
        title: { de: 'Zwei Krafttage', en: 'Two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        ruleIds: ['who-weekly-targets-adults', 'acsm-strength-two-sessions'],
      },
      {
        id: 'two-weeks-two-days',
        title: { de: 'Zwei Wochen mit zwei Krafttagen', en: 'Two weeks with two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 2 },
        ruleIds: ['who-weekly-targets-adults', 'acsm-strength-two-sessions'],
      },
    ],
  },
  {
    id: 'mtb-balance',
    name: { de: 'Ausgleich zum MTB', en: 'Balance for mountain biking' },
    summary: {
      de: 'Krafttraining als Ausgleich zum Mountainbiken, Schritt für Schritt auf zwei Tage in der Woche.',
      en: 'Strength training alongside mountain biking, step by step up to two days a week.',
    },
    steps: [
      {
        id: 'first-strength-day',
        title: { de: 'Erste Kraft-Woche', en: 'First strength week' },
        goal: { kind: 'days', categories: ['strength'], days: 1, weeks: 1 },
        ruleIds: ['complement-mtb-overuse', 'who-start-small'],
      },
      {
        id: 'first-block',
        title: { de: 'Ein Übungsblock', en: 'One practice block' },
        goal: { kind: 'block' },
        ruleIds: ['acsm-sets-per-exercise', 'acsm-effort-reps-in-reserve'],
      },
      {
        id: 'two-strength-days',
        title: { de: 'Zwei Krafttage', en: 'Two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        ruleIds: ['complement-mtb-overuse', 'acsm-strength-two-sessions'],
      },
      {
        id: 'two-weeks-two-days',
        title: { de: 'Zwei Wochen mit zwei Krafttagen', en: 'Two weeks with two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 2 },
        ruleIds: ['complement-mtb-overuse', 'acsm-strength-two-sessions'],
      },
    ],
  },
];

export const pathById = (id: string): Path | undefined => PATHS.find((p) => p.id === id);
