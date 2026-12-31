import type { Id, SessionWorkout, WorkoutTemplate } from '../model/types.ts';

/**
 * Built-in workouts (issues #64, #155). A template names only what a workout should cover; the exercises come from the
 * library (and the person's own or imported ones) when it is planned, and the dose from `dose` rules in knowledge/.
 * No numbers here: a workout has one exercise per slot it can fill.
 *
 * Equipment: everyday things most homes have (a mat or towel, a wall, a stable chair).
 */
const HOME = ['mat', 'wall', 'chair'] as const;

export const WORKOUT_TEMPLATES: readonly WorkoutTemplate[] = [
  {
    id: 'core-round',
    summary: { de: 'Bauch, Rücken und Po im Wechsel.', en: 'Abs, back and glutes in turn.' },
    name: { de: 'Rumpf-Runde', en: 'Core round' },
    slots: ['abs', 'obliques', 'lowerBack', 'abs', 'upperBack', 'glutes'],
    categories: ['core', 'strength'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
  {
    id: 'full-body',
    summary: { de: 'Einmal alles, von den Beinen bis zu den Schultern.', en: 'All of you, from legs to shoulders.' },
    name: { de: 'Ganzkörper-Kraft', en: 'Full-body strength' },
    // WHO: muscle strengthening "that involve[s] all major muscle groups" (who-weekly-targets-adults). One exercise per
    // region keeps it doable; hamstrings, calves and obliques have their places in the workouts below.
    slots: ['quads', 'glutes', 'chest', 'upperBack', 'shoulders', 'arms', 'abs'],
    categories: ['strength', 'core'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
  {
    id: 'upper-core',
    summary: {
      de: 'Drücken, Rücken und Bauch. Die Beine haben frei.',
      en: 'Pushing, back and abs. Your legs get the day off.',
    },
    name: { de: 'Oberkörper und Rumpf', en: 'Upper body and core' },
    slots: ['chest', 'upperBack', 'shoulders', 'arms', 'abs', 'obliques', 'lowerBack'],
    categories: ['strength', 'core'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
  },
  {
    id: 'legs-glutes',
    name: { de: 'Beine und Po', en: 'Legs and glutes' },
    summary: {
      de: 'Alles unterhalb der Hüfte, die Arme schauen zu.',
      en: 'Everything below the hips; your arms may watch.',
    },
    slots: ['quads', 'glutes', 'hamstrings', 'quads', 'calves'],
    categories: ['strength'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
    byChoice: true,
  },
  {
    // One exercise each for legs, upper-body pulling and pushing (time-efficient-three-movements). Without a bar or a
    // band the library has no pulling exercise, so the back gets the one that works it on the floor.
    id: 'short-three',
    name: { de: 'Kurz und rund', en: 'Short and complete' },
    summary: { de: 'Drei Übungen: Beine, Rücken, Drücken. Fertig.', en: 'Three exercises: legs, back, pushing. Done.' },
    slots: ['quads', 'upperBack', 'chest'],
    categories: ['strength', 'core'],
    equipment: [...HOME],
    activityTypeId: 'bodyweight-moderate',
    short: true,
    byChoice: true,
  },
  {
    id: 'no-equipment',
    name: { de: 'Ganzkörper ohne alles', en: 'Full body, nothing needed' },
    summary: {
      de: 'Nur du und ein Stück Boden. Geht auch im Urlaub.',
      en: 'Just you and some floor. Works on holiday too.',
    },
    slots: ['quads', 'chest', 'upperBack', 'glutes', 'arms', 'abs'],
    categories: ['strength', 'core'],
    equipment: [],
    activityTypeId: 'bodyweight-moderate',
    byChoice: true,
  },
  {
    id: 'full-body-band',
    name: { de: 'Ganzkörper mit Band', en: 'Full body with a band' },
    summary: {
      de: 'Mit Band bekommt der Rücken endlich etwas zum Ziehen.',
      en: 'With a band your back finally gets to pull.',
    },
    slots: ['quads', 'upperBack', 'chest', 'glutes', 'abs', 'glutes'],
    categories: ['strength', 'core'],
    equipment: [...HOME, 'band'],
    gear: 'band',
    activityTypeId: 'bodyweight-moderate',
    byChoice: true,
  },
  {
    id: 'full-body-dumbbell',
    name: { de: 'Ganzkörper mit Hanteln', en: 'Full body with dumbbells' },
    summary: {
      de: 'Beine, Rücken, Brust, Schultern und Arme mit Gewicht.',
      en: 'Legs, back, chest, shoulders and arms with weight.',
    },
    slots: ['quads', 'upperBack', 'chest', 'hamstrings', 'shoulders', 'arms', 'abs'],
    categories: ['strength', 'core'],
    equipment: [...HOME, 'dumbbell'],
    gear: 'dumbbell',
    activityTypeId: 'weight-training',
    byChoice: true,
  },
  {
    id: 'full-body-kettlebell',
    name: { de: 'Ganzkörper mit Kettlebell', en: 'Full body with a kettlebell' },
    summary: {
      de: 'Schwingen, heben, Schritt nach vorn. Dazu Liegestütz.',
      en: 'Swing, lift, step forward. Plus push-ups.',
    },
    slots: ['glutes', 'quads', 'hamstrings', 'chest', 'upperBack', 'abs'],
    categories: ['strength', 'core'],
    equipment: [...HOME, 'kettlebell'],
    gear: 'kettlebell',
    activityTypeId: 'weight-training',
    byChoice: true,
  },
  {
    // Hard bouts with walking in between (short-hard-bodyweight). In the study high knees came twice; here mountain
    // climbers take the second turn, so the arms get something too. Never planned, only offered or picked.
    id: 'short-hard',
    name: { de: 'Kurz und hart', en: 'Short and hard' },
    summary: {
      de: 'Eine Minute kräftig, eine Minute locker. Die Uhr sagt dir, was dran ist.',
      en: 'One minute hard, one minute easy. The clock tells you what is next.',
    },
    slots: [],
    categories: [],
    equipment: [],
    activityTypeId: 'hiit-moderate',
    timed: {
      ruleId: 'short-hard-bodyweight',
      exerciseIds: ['burpee', 'high-knees', 'split-squat-jump', 'mountain-climber', 'squat-jump'],
      mixes: [
        ['power', 'light', 'power', 'light', 'legs'],
        ['light', 'legs', 'power', 'core', 'light'],
        ['power', 'core', 'light', 'legs', 'light'],
      ],
    },
    byChoice: true,
  },
  {
    // As many rounds as the time allows (amrap-bodyweight).
    id: 'amrap',
    name: { de: 'AMRAP', en: 'AMRAP' },
    summary: {
      de: 'So viele Runden, wie in die Zeit passen. In deinem Tempo.',
      en: 'As many rounds as the time allows. At your own pace.',
    },
    slots: [],
    categories: [],
    equipment: [],
    activityTypeId: 'amrap',
    rounds: {
      ruleId: 'amrap-bodyweight',
      mixes: [
        ['power', 'upper', 'legs'],
        ['power', 'upper', 'core'],
        ['upper', 'core', 'legs'],
        ['power', 'core', 'legs'],
      ],
    },
    byChoice: true,
  },
  {
    // A new exercise every minute, the rest of the minute is the break (emom-four-exercises).
    id: 'emom',
    name: { de: 'EMOM', en: 'EMOM' },
    summary: {
      de: 'Jede Minute eine neue Übung. Was von der Minute übrig ist, ist Pause.',
      en: 'A new exercise every minute. Whatever is left of the minute is your break.',
    },
    slots: [],
    categories: [],
    equipment: [],
    activityTypeId: 'emom',
    rounds: {
      ruleId: 'emom-four-exercises',
      mixes: [
        ['power', 'upper', 'core', 'legs'],
        ['power', 'legs', 'core', 'legs'],
        ['upper', 'core', 'legs', 'legs'],
      ],
    },
    byChoice: true,
  },
  {
    // Eight short bouts (tabata-bodyweight). The study did one exercise a day; taking turns is ours.
    id: 'tabata',
    name: { de: 'Tabata', en: 'Tabata' },
    summary: {
      de: 'Achtmal 20 Sekunden kräftig, dazwischen 10 Sekunden Pause.',
      en: 'Eight times 20 seconds hard, with 10 seconds of rest in between.',
    },
    slots: [],
    categories: [],
    equipment: [],
    activityTypeId: 'tabata',
    timed: {
      ruleId: 'tabata-bodyweight',
      mixes: [
        ['power', 'light', 'legs', 'light'],
        ['light', 'power', 'light', 'core'],
        ['power', 'core', 'light', 'legs'],
      ],
    },
    byChoice: true,
  },
  {
    // Slow moves first, then holds (stretch-flexibility-dose). Which ones and how many is our choice; it trains no
    // muscle group, so it never counts as a day of strength.
    id: 'mobility-round',
    name: { de: 'Beweglichkeits-Runde', en: 'Mobility round' },
    summary: {
      de: 'Langsam in Bewegung kommen, dann dehnen. Keine Yogastunde, dafür brauchst du nur etwas Platz.',
      en: 'Slow moves first, then stretches. Not a yoga class, but all you need is some space.',
    },
    slots: [],
    categories: [],
    equipment: ['mat', 'wall'],
    activityTypeId: 'stretching',
    stretches: {
      ruleId: 'stretch-flexibility-dose',
      moves: ['cat-cow', 'torso-rotation', 'cobra'],
      holds: [
        'childs-pose',
        'hip-flexor-stretch',
        'hamstring-stretch',
        'figure-four',
        'doorway-chest-stretch',
        'knee-to-chest',
      ],
      count: 6,
    },
    byChoice: true,
  },
];

const STRETCHING = new Set(WORKOUT_TEMPLATES.filter((t) => t.stretches).map((t) => t.id));
/** Stretches work on flexibility, so their muscle groups count for no day of strength and tire nobody. */
export const isStretching = (w: Pick<SessionWorkout, 'templateId'>): boolean => STRETCHING.has(w.templateId);

/**
 * Running with walking breaks (#354). Not among the workouts to choose from: only a plan brings it, and which run it is
 * stands in the session (`SessionWorkout.run`).
 */
export const WALK_RUN: WorkoutTemplate = {
  id: 'walk-run',
  name: { de: 'Laufen mit Gehpausen', en: 'Run with walking breaks' },
  summary: {
    de: 'Lauf so langsam, dass du dich dabei noch unterhalten kannst. Die Uhr sagt dir, wann du gehst und wann du läufst.',
    en: 'Run slowly enough to hold a conversation. The clock tells you when to walk and when to run.',
  },
  slots: [],
  categories: [],
  equipment: [],
  activityTypeId: 'jogging',
  walkRun: { ruleId: 'walk-run-novice' },
};

/** A workout by its id, also one that is not among those to choose from. */
export const workoutTemplate = (id: Id | undefined): WorkoutTemplate | undefined =>
  [...WORKOUT_TEMPLATES, WALK_RUN].find((t) => t.id === id);
