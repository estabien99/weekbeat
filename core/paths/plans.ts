import type { Path } from '../model/types.ts';

/**
 * Workout plans over a few weeks (#351): each step says on how many days, with which workouts and about how long. The
 * days and the growth keep to the named rules; the lengths, how many weeks and which workouts take turns are our own
 * pick (knowledge/SOURCES.md). No step asks for more than two days, and a missed week loses nothing.
 */
const TWO_DAYS = ['acsm-strength-two-sessions', 'acsm-bodyweight-counts'];

export const PLANS: readonly Path[] = [
  {
    id: 'plan-stronger',
    kind: 'plan',
    name: { de: 'Sechs Wochen stärker', en: 'Six weeks stronger' },
    summary: {
      de: 'Zwei Krafttage pro Woche, erst kurz, dann länger. Mit Hanteln, Kettlebell oder Band, wenn du welche hast. Die letzte Woche ist leicht.',
      en: 'Two strength days a week, short at first, then longer. With dumbbells, a kettlebell or a band if you have them. The last week is easy.',
    },
    steps: [
      {
        id: 'short-start',
        title: { de: 'Kurz reinkommen', en: 'A short start' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        workouts: ['short-three'],
        minutes: 15,
        ruleIds: ['who-start-small', 'time-efficient-three-movements', ...TWO_DAYS],
      },
      {
        id: 'all-of-you',
        title: { de: 'Einmal alles', en: 'All of you' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        workouts: ['no-equipment'],
        minutes: 25,
        ruleIds: ['acsm-progression-options', 'acsm-sets-per-exercise', ...TWO_DAYS],
      },
      {
        id: 'more',
        title: { de: 'Mehr dranhängen', en: 'A little more' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 3 },
        workouts: ['full-body-dumbbell', 'full-body-kettlebell', 'full-body-band', 'full-body'],
        minutes: 40,
        ruleIds: ['acsm-progression-options', 'acsm-progression-optional', 'progression-no-proven-cap'],
      },
      {
        id: 'easy-week',
        title: { de: 'Leichte Woche', en: 'Easy week' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        workouts: ['short-three'],
        minutes: 15,
        ruleIds: ['deload-strength', 'time-efficient-three-movements'],
      },
    ],
  },
  {
    id: 'plan-clock',
    kind: 'plan',
    name: { de: 'Vier Wochen gegen die Uhr', en: 'Four weeks against the clock' },
    summary: {
      de: 'Kurz und kräftig: AMRAP, Tabata und EMOM im Wechsel, höchstens zweimal pro Woche.',
      en: 'Short and hard: AMRAP, Tabata and EMOM in turn, twice a week at most.',
    },
    steps: [
      {
        id: 'first-rounds',
        title: { de: 'Die ersten Runden', en: 'The first rounds' },
        goal: { kind: 'days', categories: ['hiit'], days: 1, weeks: 1 },
        workouts: ['amrap'],
        minutes: 15,
        ruleIds: ['who-start-small', 'amrap-bodyweight'],
      },
      {
        id: 'twice',
        title: { de: 'Zweimal gegen die Uhr', en: 'Twice against the clock' },
        goal: { kind: 'days', categories: ['hiit'], days: 2, weeks: 1 },
        workouts: ['amrap', 'tabata'],
        minutes: 15,
        ruleIds: ['hard-sessions-two', 'amrap-bodyweight', 'tabata-bodyweight'],
      },
      {
        id: 'all-three',
        title: { de: 'Alle drei im Wechsel', en: 'All three in turn' },
        goal: { kind: 'days', categories: ['hiit'], days: 2, weeks: 2 },
        workouts: ['emom', 'amrap', 'tabata'],
        minutes: 15,
        ruleIds: ['hard-sessions-two', 'emom-four-exercises', 'amrap-bodyweight', 'tabata-bodyweight'],
      },
    ],
  },
];
