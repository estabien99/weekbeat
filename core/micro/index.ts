import { pausePeriods } from '../game/state.ts';
import { adultWeeklyTarget, doseFor } from '../knowledge.ts';
import type {
  Exercise,
  Household,
  I18nText,
  Id,
  IsoDate,
  KnowledgeRule,
  PracticeBlock,
  PracticeSet,
  Profile,
} from '../model/types.ts';
import { practiceDose, type PracticeDose } from '../practice/index.ts';
import { toIsoDate } from '../week.ts';

/**
 * Micro sessions and micro sets (#107). Micro sessions are 2–10 minute breaks logged from the Mikro card; micro sets
 * fill a weekly counter. Everything here is derived from logs, sets and tests; nothing is stored. The planner never
 * places either.
 */

/** Length of a micro session in minutes (owner decision 01.12.2026, concept doc → "Paths 2"); the person picks. */
export const MICRO_MINUTES = { min: 2, max: 10 } as const;

/**
 * A micro routine on the Mikro card: one catalogue activity, logged as a micro session. Every routine is
 * office-friendly (standing, no floor, no jumps, no sweat). Its minutes are the person's choice within
 * `MICRO_MINUTES`; no routine has a dose of its own.
 */
export interface MicroRoutine {
  id: Id;
  name: I18nText;
  /** One line on what to do. */
  how: I18nText;
  activityTypeId: Id;
  ruleIds: Id[];
}

export const MICRO_ROUTINES: readonly MicroRoutine[] = [
  {
    id: 'brisk-walk',
    name: { de: 'Zügig gehen', en: 'Brisk walk' },
    how: { de: 'Steh auf und geh ein paar Minuten zügig.', en: 'Get up and walk briskly for a few minutes.' },
    activityTypeId: 'brisk-walking',
    ruleIds: ['who-any-bout-counts', 'nhs-break-up-sitting'],
  },
  {
    id: 'stretch-standing',
    name: { de: 'Im Stehen dehnen', en: 'Stretch standing' },
    how: { de: 'Steh auf und dehne dich im Stehen, ohne Matte.', en: 'Get up and stretch standing, no mat needed.' },
    activityTypeId: 'stretching',
    ruleIds: ['who-limit-sedentary', 'nhs-break-up-sitting'],
  },
  {
    id: 'stairs',
    name: { de: 'Treppe hoch', en: 'Up the stairs' },
    how: { de: 'Geh zügig, aber sicher eine Treppe hoch.', en: 'Walk up a staircase at a fast but safe pace.' },
    activityTypeId: 'stair-climbing',
    ruleIds: ['stair-snacks-workday', 'who-any-bout-counts'],
  },
];

/** Days since 1970-01-01 for a local date (same date, same number). */
const dayNumber = (d: IsoDate) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);

/**
 * Up to two routines for a day: those of the person's micro path first (e.g. stairs on the stair path), the rest
 * rotated by date. Same day, same routines.
 */
export function routinesFor(day: IsoDate, pathActivityIds: readonly Id[] = []): MicroRoutine[] {
  const preferred = MICRO_ROUTINES.filter((r) => pathActivityIds.includes(r.activityTypeId));
  const rest = MICRO_ROUTINES.filter((r) => !preferred.includes(r));
  const n = dayNumber(day);
  const rotated = rest.map((_, i) => rest[(n + i) % rest.length]!);
  return [...preferred, ...rotated].slice(0, 2);
}

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
const mondayOf = (d: IsoDate): IsoDate => addDays(d, -((new Date(`${d}T12:00`).getDay() + 6) % 7));

/** The main exercise of a family: what a variant points to with `variantOf`, else the exercise itself. */
export const familyOf = (exerciseId: Id, exercises: readonly Exercise[]): Id =>
  exercises.find((e) => e.id === exerciseId)?.variantOf ?? exerciseId;

/** One of the person's own tests of an exercise: from the counter or from an Übungsblock (start test or retest). */
export interface OwnTest {
  exerciseId: Id;
  on: IsoDate;
  reps: number;
}

/** The person's tests, newest first: micro tests and the tests of their blocks. */
export function ownTests(profileId: Id, sets: readonly PracticeSet[], blocks: readonly PracticeBlock[]): OwnTest[] {
  const tests: OwnTest[] = [];
  for (const s of sets) {
    if (s.profileId === profileId && s.test && s.exerciseId && s.reps !== undefined) {
      tests.push({ exerciseId: s.exerciseId, on: s.at.slice(0, 10), reps: s.reps });
    }
  }
  for (const b of blocks) {
    if (b.profileId !== profileId) continue;
    tests.push({ exerciseId: b.exerciseId, ...b.test });
    if (b.retest) tests.push({ exerciseId: b.exerciseId, ...b.retest });
  }
  return tests.sort((a, b) => b.on.localeCompare(a.on));
}

/** The newest test of an exercise. */
export const latestTest = (exerciseId: Id, tests: readonly OwnTest[]): OwnTest | undefined =>
  tests.find((t) => t.exerciseId === exerciseId);

/**
 * Per-set cap from the person's newest test of the exercise: the tested maximum minus 2–3 repetitions in reserve
 * (`practiceDose`, `acsm-effort-reps-in-reserve`). Undefined without a test or a dose rule.
 */
export function setCap(exercise: Exercise, tests: readonly OwnTest[], rules: readonly KnowledgeRule[]) {
  const test = latestTest(exercise.id, tests);
  return test ? practiceDose(exercise, test.reps, rules) : undefined;
}

/**
 * Weekly set goal for one exercise family: sets per exercise (`acsm-sets-per-exercise`: at least 2, more adds less
 * beyond 2–3) times the WHO's strength days (2), spread over the week as the person likes
 * (`minimal-dose-frequency-free`). With today's rules: 4–6 sets.
 */
export function weeklySetGoal(
  exercise: Exercise,
  rules: readonly KnowledgeRule[],
): { min: number; max: number; ruleIds: Id[] } | undefined {
  const dose = doseFor(exercise.category, rules);
  const days = adultWeeklyTarget(rules)?.strengthDaysMin;
  const spread = rules.some((r) => r.id === 'minimal-dose-frequency-free');
  if (!dose?.sets || !days || !spread) return undefined;
  return {
    min: dose.sets.min * days,
    max: dose.sets.max * days,
    ruleIds: [...dose.ruleIds, 'who-weekly-targets-adults', 'minimal-dose-frequency-free'],
  };
}

export interface WeeklyCounter {
  /** Main exercise of the family the counter is for. */
  familyId: Id;
  /** Micro sets of the family this week (paused days and tests not counted). */
  done: number;
  /** `done`, but never beyond the goal's maximum: no credit beyond it. */
  counted: number;
  goal: { min: number; max: number };
  /** The week's goal is reached (at least `goal.min`). */
  reached: boolean;
  ruleIds: Id[];
}

/**
 * The weekly counter of a person for an exercise family on `today`: micro sets (no block, not a test) of the family
 * from Monday to Sunday. A missed day loses nothing; paused days don't count. Same inputs, same counter.
 */
export function weeklyCounter(input: {
  profile: Profile;
  familyId: Id;
  sets: readonly PracticeSet[];
  exercises: readonly Exercise[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
}): WeeklyCounter | undefined {
  const { profile, familyId, exercises, rules, today } = input;
  const main = exercises.find((e) => e.id === familyId);
  const goal = main && weeklySetGoal(main, rules);
  if (!goal) return undefined;
  const from = mondayOf(today);
  const to = addDays(from, 7);
  const pauses = pausePeriods(profile, today);
  const done = input.sets.filter((s) => {
    const day = s.at.slice(0, 10);
    return (
      s.profileId === profile.id &&
      !s.blockId &&
      !s.test &&
      !!s.exerciseId &&
      familyOf(s.exerciseId, exercises) === familyId &&
      day >= from &&
      day < to &&
      !pauses.some((p) => p.from <= day && day <= p.to)
    );
  }).length;
  return {
    familyId,
    done,
    counted: Math.min(done, goal.max),
    goal: { min: goal.min, max: goal.max },
    reached: done >= goal.min,
    ruleIds: goal.ruleIds,
  };
}

/**
 * Levels of an exercise family from its `easierId` / `harderId` links: the main exercise is 0, an easier variant
 * one less, a harder one one more. Variants without links (another hand position) share the main exercise's level.
 */
export function familyLevels(familyId: Id, exercises: readonly Exercise[]): Map<Id, number> {
  const members = exercises.filter((e) => e.id === familyId || e.variantOf === familyId);
  const levels = new Map<Id, number>([[familyId, 0]]);
  const queue: Id[] = [familyId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const level = levels.get(id)!;
    const e = members.find((m) => m.id === id);
    const links: [Id | undefined, number][] = [
      [e?.easierId, level - 1],
      [e?.harderId, level + 1],
      ...members.flatMap((m): [Id, number][] =>
        m.harderId === id ? [[m.id, level - 1]] : m.easierId === id ? [[m.id, level + 1]] : [],
      ),
    ];
    for (const [next, l] of links) {
      if (next && members.some((m) => m.id === next) && !levels.has(next)) {
        levels.set(next, l);
        queue.push(next);
      }
    }
  }
  for (const m of members) if (!levels.has(m.id)) levels.set(m.id, 0);
  return levels;
}

export interface VariantOfDay {
  exercise: Exercise;
  /** The person's level in the family. */
  level: number;
  /** Day target from the person's own test of this variant; absent until they test it. */
  dose?: PracticeDose;
  /** Even one repetition with the reserve kept is too much: the exercise that set the level, to do instead. */
  insteadId?: Id;
}

/**
 * "Variante des Tages" (owner decision 01.12.2026): a different variant of the family each day at the person's
 * level, in a fixed rotation (same date, same variant). The level is the hardest one where one of the person's own
 * tests leaves at least one repetition with the reserve kept; with tests that are all too hard, the easiest level;
 * without a test, the main exercise's level. A variant the person has not tested yet comes without a dose: test it
 * first.
 */
export function variantOfDay(input: {
  familyId: Id;
  exercises: readonly Exercise[];
  tests: readonly OwnTest[];
  rules: readonly KnowledgeRule[];
  day: IsoDate;
}): VariantOfDay | undefined {
  const { familyId, exercises, tests, rules, day } = input;
  const levels = familyLevels(familyId, exercises);
  const members = exercises.filter((e) => levels.has(e.id));
  if (members.length === 0) return undefined;
  const tested = members.flatMap((e) => {
    const t = latestTest(e.id, tests);
    const dose = t && practiceDose(e, t.reps, rules);
    return dose ? [{ e, dose, level: levels.get(e.id)! }] : [];
  });
  const usable = tested
    .filter((t) => !t.dose.tooHard)
    .sort((a, b) => b.level - a.level || a.e.id.localeCompare(b.e.id));
  const level = usable[0]?.level ?? (tested.length > 0 ? Math.min(...levels.values()) : 0);
  const atLevel = members.filter((e) => levels.get(e.id) === level).sort((a, b) => a.id.localeCompare(b.id));
  const exercise = atLevel[dayNumber(day) % atLevel.length]!;
  const dose = tested.find((t) => t.e.id === exercise.id)?.dose;
  const instead = dose?.tooHard ? usable.find((u) => u.level === level)?.e.id : undefined;
  return { exercise, level, ...(dose ? { dose } : {}), ...(instead ? { insteadId: instead } : {}) };
}

/**
 * The household's shared counter (owner decision 01.12.2026), only in a cooperative household: every member's
 * counted sets of the family against the sum of their goals. One number for the household, nothing per person (no
 * ranking). Members who have not tested the family yet are not part of it.
 */
export function householdCounter(input: {
  household: Household;
  profiles: readonly Profile[];
  familyId: Id;
  sets: readonly PracticeSet[];
  blocks: readonly PracticeBlock[];
  exercises: readonly Exercise[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
}): { done: number; goal: { min: number; max: number }; members: number } | undefined {
  const { household, familyId, exercises } = input;
  if (household.gameMode !== 'cooperative') return undefined;
  const counters = input.profiles.flatMap((profile) => {
    if (!household.memberIds.includes(profile.id)) return [];
    const tests = ownTests(profile.id, input.sets, input.blocks);
    if (!tests.some((t) => familyOf(t.exerciseId, exercises) === familyId)) return [];
    const c = weeklyCounter({ ...input, profile });
    return c ? [c] : [];
  });
  if (counters.length < 2) return undefined;
  return {
    done: counters.reduce((n, c) => n + c.counted, 0),
    goal: {
      min: counters.reduce((n, c) => n + c.goal.min, 0),
      max: counters.reduce((n, c) => n + c.goal.max, 0),
    },
    members: counters.length,
  };
}
