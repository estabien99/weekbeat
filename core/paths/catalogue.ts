import type { Path } from '../model/types.ts';
import { PLANS } from './plans.ts';

/**
 * Paths that ship with the app (#66, #107). Every step names the knowledge rules it is built on (paths.test.ts
 * checks they exist); a step's numbers come from those rules or are smaller first steps toward them
 * (`who-start-small`). Skill steps take their numbers from the person's own test.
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
        // Two weeks with one strength day do as well: weeks of our own on the way to the two days (knowledge/SOURCES.md).
        goal: { kind: 'block', or: { kind: 'days', categories: ['strength'], days: 1, weeks: 2 } },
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
      de: 'Kraft für Rumpf und Beine als Ausgleich zum Mountainbiken, Schritt für Schritt auf zwei Tage in der Woche.',
      en: 'Trunk and leg strength alongside mountain biking, step by step up to two days a week.',
    },
    steps: [
      {
        id: 'first-strength-day',
        title: { de: 'Erste Kraft-Woche', en: 'First strength week' },
        goal: { kind: 'days', categories: ['strength'], days: 1, weeks: 1 },
        ruleIds: ['complement-mtb-overuse', 'who-start-small'],
      },
      {
        // Owner decision 01.12.2026: the source names the strained areas (neck, hand/wrist, low back, knees) but no
        // exercises; picking trunk and leg exercises for them is our own choice (knowledge/SOURCES.md, low).
        id: 'trunk-leg-block',
        title: { de: 'Übungsblock für Rumpf oder Beine', en: 'Practice block for trunk or legs' },
        goal: {
          kind: 'block',
          exerciseIds: ['glute-bridge', 'bird-dog', 'superman', 'lunge', 'reverse-lunge', 'prisoner-squat'],
          or: { kind: 'days', categories: ['strength'], days: 1, weeks: 2 },
        },
        ruleIds: ['complement-mtb-overuse', 'acsm-sets-per-exercise', 'acsm-effort-reps-in-reserve'],
      },
      {
        id: 'two-weeks-two-days',
        title: { de: 'Zwei Wochen mit zwei Krafttagen', en: 'Two weeks with two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 2 },
        ruleIds: ['complement-mtb-overuse', 'acsm-strength-two-sessions', 'who-weekly-targets-adults'],
      },
    ],
  },
  {
    id: 'stay-flexible',
    name: { de: 'Beweglich bleiben', en: 'Stay flexible' },
    summary: {
      de: 'Dehnen und Mobilität an immer mehr Tagen der Woche, für mehr Beweglichkeit.',
      en: 'Stretching and mobility on more and more days of the week, for flexibility.',
    },
    steps: [
      {
        id: 'two-days',
        title: { de: 'Zwei Beweglichkeitstage', en: 'Two flexibility days' },
        goal: { kind: 'days', categories: ['mobility'], days: 2, weeks: 1 },
        ruleIds: ['who-start-small', 'stretch-flexibility-dose', 'stretch-no-injury-claim'],
      },
      {
        id: 'three-days',
        title: { de: 'Drei Beweglichkeitstage', en: 'Three flexibility days' },
        goal: { kind: 'days', categories: ['mobility'], days: 3, weeks: 1 },
        ruleIds: ['who-start-small', 'stretch-flexibility-dose'],
      },
      {
        id: 'five-days-two-weeks',
        title: { de: 'Zwei Wochen mit fünf Beweglichkeitstagen', en: 'Two weeks with five flexibility days' },
        goal: { kind: 'days', categories: ['mobility'], days: 5, weeks: 2 },
        ruleIds: ['stretch-flexibility-dose', 'stretch-no-injury-claim'],
      },
    ],
  },
  {
    id: 'yoga-routine',
    name: { de: 'Yoga-Routine', en: 'Yoga routine' },
    summary: {
      de: 'Ein fester Yoga-Tag in der Woche, später Yoga als Krafttraining dazu.',
      en: 'One yoga day a week, later yoga as strength training too.',
    },
    steps: [
      {
        id: 'first-yoga-week',
        title: { de: 'Erste Yoga-Woche', en: 'First yoga week' },
        goal: { kind: 'days', activityIds: ['yoga', 'power-yoga'], days: 1, weeks: 1 },
        ruleIds: ['who-start-small', 'yoga-weekly-beginners'],
      },
      {
        id: 'four-yoga-weeks',
        title: { de: 'Vier Wochen mit Yoga', en: 'Four weeks with yoga' },
        goal: { kind: 'days', activityIds: ['yoga', 'power-yoga'], days: 1, weeks: 4 },
        ruleIds: ['yoga-weekly-beginners', 'yoga-fitness-older-adults'],
      },
      {
        id: 'yoga-or-strength-two-days',
        title: { de: 'Zwei Tage Yoga oder Kraft', en: 'Two days of yoga or strength' },
        goal: { kind: 'days', categories: ['strength'], activityIds: ['yoga', 'power-yoga'], days: 2, weeks: 1 },
        ruleIds: ['nhs-yoga-pilates-strengthening', 'who-weekly-targets-adults'],
      },
    ],
  },
  {
    id: 'active-150',
    name: { de: '150 Minuten Bewegung', en: '150 minutes of activity' },
    summary: {
      de: 'Schritt für Schritt zu 150 Minuten Bewegung in der Woche, wie es die WHO empfiehlt. Jede Minute zählt.',
      en: 'Step by step to 150 minutes of activity a week, as the WHO recommends. Every minute counts.',
    },
    steps: [
      {
        id: 'half-way',
        title: { de: '75 Minuten in einer Woche', en: '75 minutes in a week' },
        goal: { kind: 'minutes', minutes: 75, weeks: 1 },
        ruleIds: ['who-start-small', 'who-any-bout-counts'],
      },
      {
        id: 'full-target',
        title: { de: '150 Minuten in einer Woche', en: '150 minutes in a week' },
        goal: { kind: 'minutes', minutes: 150, weeks: 1 },
        ruleIds: ['who-weekly-targets-adults', 'who-any-bout-counts'],
      },
      {
        id: 'four-weeks',
        title: { de: 'Vier Wochen mit 150 Minuten', en: 'Four weeks with 150 minutes' },
        goal: { kind: 'minutes', minutes: 150, weeks: 4 },
        ruleIds: ['who-weekly-targets-adults', 'who-any-bout-counts'],
      },
    ],
  },
  {
    id: 'strength-meets-yoga',
    name: { de: 'Kraft trifft Yoga', en: 'Strength meets yoga' },
    summary: {
      de: 'Zu deinen Krafttagen kommt Yoga oder Dehnen dazu, erst an einem Tag, dann an zwei.',
      en: 'Yoga or stretching joins your strength days, first on one day, then on two.',
    },
    steps: [
      {
        id: 'first-calm-day',
        title: { de: 'Ein ruhiger Tag', en: 'One calm day' },
        goal: { kind: 'days', categories: ['mobility'], days: 1, weeks: 1 },
        ruleIds: ['who-start-small', 'yoga-weekly-beginners'],
      },
      {
        id: 'two-strength-days',
        title: { de: 'Zwei Krafttage', en: 'Two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        ruleIds: ['who-weekly-targets-adults', 'acsm-strength-two-sessions'],
      },
      {
        id: 'two-weeks-two-calm-days',
        title: { de: 'Zwei Wochen mit zwei ruhigen Tagen', en: 'Two weeks with two calm days' },
        goal: { kind: 'days', categories: ['mobility'], days: 2, weeks: 2 },
        ruleIds: ['who-start-small', 'stretch-flexibility-dose'],
      },
    ],
  },
  {
    id: 'big-tour',
    name: { de: 'Auf große Tour', en: 'Ready for a big tour' },
    summary: {
      de: 'Ausdauer und Kraft für lange Wanderungen: Schritt für Schritt mehr Gehen, Laufen oder Wandern in der Woche.',
      en: 'Endurance and strength for long hikes: step by step more walking, running or hiking in the week.',
    },
    steps: [
      {
        id: 'two-days-out',
        title: { de: 'Zwei Tage unterwegs', en: 'Two days on your feet' },
        goal: { kind: 'days', categories: ['endurance'], days: 2, weeks: 1 },
        ruleIds: ['who-start-small', 'who-any-bout-counts'],
      },
      {
        id: 'strong-legs',
        title: { de: 'Zwei Krafttage', en: 'Two strength days' },
        goal: { kind: 'days', categories: ['strength'], days: 2, weeks: 1 },
        ruleIds: ['who-weekly-targets-adults', 'acsm-strength-two-sessions'],
      },
      {
        id: 'two-weeks-on-the-way',
        title: { de: 'Zwei Wochen mit 150 Minuten unterwegs', en: 'Two weeks with 150 minutes on your feet' },
        goal: { kind: 'minutes', categories: ['endurance'], minutes: 150, weeks: 2 },
        ruleIds: ['who-weekly-targets-adults', 'who-any-bout-counts'],
      },
    ],
  },
  {
    id: 'active-breaks',
    kind: 'micro',
    name: { de: 'Bewegte Pause', en: 'Active breaks' },
    summary: {
      de: 'Kurze Bewegungspausen an mehr Tagen der Woche: weniger sitzen, jede Bewegung zählt.',
      en: 'Short movement breaks on more days of the week: sit less, every bit of movement counts.',
    },
    steps: [
      {
        id: 'three-days',
        title: { de: 'Drei Tage mit Pause', en: 'Three days with a break' },
        goal: { kind: 'micro', days: 3, weeks: 1 },
        ruleIds: ['who-limit-sedentary', 'nhs-break-up-sitting', 'who-start-small'],
      },
      {
        id: 'five-days',
        title: { de: 'Fünf Tage mit Pause', en: 'Five days with a break' },
        goal: { kind: 'micro', days: 5, weeks: 1 },
        ruleIds: ['who-limit-sedentary', 'nhs-break-up-sitting', 'who-sedentary-no-threshold'],
      },
      {
        id: 'two-weeks-five-days',
        title: { de: 'Zwei Wochen mit fünf Tagen', en: 'Two weeks with five days' },
        goal: { kind: 'micro', days: 5, weeks: 2 },
        ruleIds: ['who-limit-sedentary', 'who-any-bout-counts', 'who-sedentary-no-threshold'],
      },
    ],
  },
  {
    id: 'stair-snacks',
    kind: 'micro',
    name: { de: 'Treppen-Snacks', en: 'Stair snacks' },
    summary: {
      de: 'Zügig die Treppe hoch, verteilt über den Arbeitstag, an immer mehr Tagen der Woche.',
      en: 'Briskly up the stairs, spread over the workday, on more and more days of the week.',
    },
    steps: [
      {
        id: 'two-days',
        title: { de: 'Zwei Treppentage', en: 'Two stair days' },
        goal: { kind: 'micro', activityIds: ['stair-climbing'], days: 2, weeks: 1 },
        ruleIds: ['who-start-small', 'stair-snacks-workday', 'who-any-bout-counts'],
      },
      {
        id: 'four-days',
        title: { de: 'Vier Treppentage', en: 'Four stair days' },
        goal: { kind: 'micro', activityIds: ['stair-climbing'], days: 4, weeks: 1 },
        ruleIds: ['stair-snacks-workday', 'snacks-cardiorespiratory-fitness'],
      },
      {
        id: 'two-weeks-four-days',
        title: { de: 'Zwei Wochen mit vier Treppentagen', en: 'Two weeks with four stair days' },
        goal: { kind: 'micro', activityIds: ['stair-climbing'], days: 4, weeks: 2 },
        ruleIds: ['stair-snacks-workday', 'snacks-cardiorespiratory-fitness', 'who-any-bout-counts'],
      },
    ],
  },
  ...PLANS,
];

/**
 * Paths nobody can start any more. They stay readable, so what people did on them keeps its badge. The push-up path
 * became part of the push-up journey (#177, core/model/pushUpPath.ts).
 */
export const RETIRED_PATHS: readonly Path[] = [
  {
    id: 'push-up-skill',
    name: { de: 'Liegestütz-Pfad', en: 'Push-up path' },
    summary: {
      de: 'Vom Liegestütz auf den Knien bis zu erhöhten Füßen: jeder Schritt schlägt deinen eigenen Test.',
      en: 'From knee push-ups to feet raised: every step beats your own test.',
    },
    steps: [
      {
        id: 'knee-push-up',
        title: { de: 'Liegestütz auf den Knien', en: 'Knee push-up' },
        goal: { kind: 'skill', exerciseId: 'knee-push-up' },
        ruleIds: ['pushup-easier-position', 'acsm-effort-reps-in-reserve', 'acsm-progression-options'],
      },
      {
        id: 'push-up',
        title: { de: 'Liegestütz', en: 'Push-up' },
        goal: { kind: 'skill', exerciseId: 'push-up' },
        ruleIds: ['acsm-bodyweight-counts', 'acsm-effort-reps-in-reserve', 'acsm-progression-options'],
      },
      {
        id: 'decline-push-up',
        title: { de: 'Liegestütz mit erhöhten Füßen', en: 'Decline push-up' },
        goal: { kind: 'skill', exerciseId: 'decline-push-up' },
        ruleIds: ['acsm-progression-options', 'acsm-progression-optional', 'acsm-effort-reps-in-reserve'],
      },
    ],
  },
];

/** Every path a person may have walked, the retired ones too. */
export const ALL_PATHS: readonly Path[] = [...PATHS, ...RETIRED_PATHS];

export const pathById = (id: string): Path | undefined => ALL_PATHS.find((p) => p.id === id);
