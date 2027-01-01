/**
 * Strict row validation for data that comes from outside the app (import files). Every table has a schema;
 * unknown fields, wrong types, unknown enum values and non-https URLs are rejected. Small on purpose: no
 * dependency, and the schemas sit next to the model they check.
 */

import {
  AIM_KINDS,
  AIM_WENT,
  SONG_KINDS,
  SONG_UNITS,
  SNACK_PARTS,
  EFFORTS,
  ACTIVITY_CATEGORIES,
  PLAN_STYLES,
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  EXERCISE_LICENCES,
  HOME_GEAR,
  GENRES,
  HUMOURS,
  LOOKS,
  REMIX_DIRECTIONS,
  YEAR_UNITS,
  MIX_AMOUNTS,
  MUSCLE_GROUPS,
} from './types.ts';

type Check = (v: unknown, path: string) => string | null;

const ok = null;
const fail = (path: string, what: string) => `${path}: ${what}`;

const str: Check = (v, p) => (typeof v === 'string' ? ok : fail(p, 'expected text'));
const nonEmpty: Check = (v, p) => (typeof v === 'string' && v.trim() !== '' ? ok : fail(p, 'expected non-empty text'));
const num: Check = (v, p) => (typeof v === 'number' && Number.isFinite(v) ? ok : fail(p, 'expected a number'));
const positive: Check = (v, p) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? ok : fail(p, 'expected a positive number');
const bool: Check = (v, p) => (typeof v === 'boolean' ? ok : fail(p, 'expected true/false'));
const isTrue: Check = (v, p) => (v === true ? ok : fail(p, 'expected true'));
const pattern =
  (re: RegExp, what: string): Check =>
  (v, p) =>
    typeof v === 'string' && re.test(v) ? ok : fail(p, what);
const isoDate = pattern(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const isoDateTime = pattern(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/,
  'expected a date-time',
);
const hhmm = pattern(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm');

/** Only https links may be stored: blocks javascript:, data: and plain-http URLs. */
export const httpsUrl: Check = (v, p) => {
  if (typeof v !== 'string') return fail(p, 'expected a URL');
  try {
    return new URL(v).protocol === 'https:' ? ok : fail(p, 'only https links are allowed');
  } catch {
    return fail(p, 'expected a URL');
  }
};

const oneOf =
  (...values: (string | number | boolean)[]): Check =>
  (v, p) =>
    values.includes(v as string | number | boolean) ? ok : fail(p, `expected one of ${values.join(', ')}`);

const arr =
  (item: Check): Check =>
  (v, p) => {
    if (!Array.isArray(v)) return fail(p, 'expected a list');
    for (const [i, x] of v.entries()) {
      const e = item(x, `${p}[${i}]`);
      if (e) return e;
    }
    return ok;
  };

const OPTIONAL = Symbol('optional');
type Field = Check | { [OPTIONAL]: Check };
const opt = (c: Check): Field => ({ [OPTIONAL]: c });

const obj =
  (shape: Record<string, Field>): Check =>
  (v, p) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(p, 'expected an object');
    const rec = v as Record<string, unknown>;
    // Own keys only: `in` would also accept inherited names such as toString or __proto__.
    for (const key of Object.keys(rec)) if (!Object.hasOwn(shape, key)) return fail(`${p}.${key}`, 'unknown field');
    for (const [key, field] of Object.entries(shape)) {
      const optional = typeof field === 'object';
      const check = optional ? field[OPTIONAL] : field;
      if (rec[key] === undefined) {
        if (optional) continue;
        return fail(`${p}.${key}`, 'missing');
      }
      const e = check(rec[key], `${p}.${key}`);
      if (e) return e;
    }
    return ok;
  };

const text = obj({ de: str, en: str });
const goal = obj({
  kind: oneOf('sessions', 'minutes', 'distance'),
  target: num,
  categories: opt(arr(str)),
  activityTypeIds: opt(arr(nonEmpty)),
  lead: opt(isTrue),
  usual: opt(obj({ distanceKm: num, durationMin: num })),
});
const weekday = oneOf(1, 2, 3, 4, 5, 6, 7);
const whole: Check = (v, p) => (Number.isInteger(v) && (v as number) >= 0 ? ok : fail(p, 'expected a whole number'));
const wholeFrom1: Check = (v, p) =>
  Number.isInteger(v) && (v as number) >= 1 ? ok : fail(p, 'expected a whole number from 1');
const practiceTest = obj({ on: isoDate, reps: whole });
const source = obj({ title: str, url: httpsUrl });
const confidence = oneOf('low', 'medium', 'high');

const exerciseLicence = oneOf(...EXERCISE_LICENCES);
const authors: Check = (v, p) =>
  arr(nonEmpty)(v, p) ?? (Array.isArray(v) && v.length ? ok : fail(p, 'expected an author'));
const changes = oneOf('adapted', 'verbatim');
const sourcesByKind: Record<string, Check> = {
  wger: obj({
    kind: str,
    uuid: pattern(/^[0-9a-f-]{36}$/, 'expected a uuid'),
    wgerId: positive,
    url: httpsUrl,
    licence: exerciseLicence,
    authors,
    changes,
    retrieved: isoDate,
  }),
  pack: obj({
    kind: str,
    pack: nonEmpty,
    url: opt(httpsUrl),
    licence: exerciseLicence,
    authors,
    changes,
    retrieved: isoDate,
  }),
  own: obj({ kind: str, createdBy: opt(nonEmpty), createdAt: isoDateTime }),
};
/** Attribution is required for everything that is not the person's own: the check picks the schema by `kind`. */
const exerciseSource: Check = (v, p) => {
  const kind = v && typeof v === 'object' ? (v as Record<string, unknown>).kind : undefined;
  const check = typeof kind === 'string' && Object.hasOwn(sourcesByKind, kind) ? sourcesByKind[kind] : undefined;
  return check ? check(v, p) : fail(`${p}.kind`, 'expected one of wger, pack, own');
};
const muscle = oneOf(...MUSCLE_GROUPS);

/** An exercise row: own, imported from a pack, or (in a pack) a wger adaptation. */
export const exerciseRow = obj({
  id: nonEmpty,
  name: obj({ de: nonEmpty, en: nonEmpty }),
  steps: obj({ de: arr(nonEmpty), en: arr(nonEmpty) }),
  category: oneOf(...EXERCISE_CATEGORIES),
  primary: arr(muscle),
  secondary: arr(muscle),
  equipment: arr(oneOf(...EQUIPMENT)),
  hold: opt(bool),
  sides: opt(oneOf('each', 'alternating')),
  level: opt(oneOf('beginner', 'intermediate', 'advanced')),
  easierId: opt(nonEmpty),
  harderId: opt(nonEmpty),
  variantOf: opt(nonEmpty),
  note: opt(str),
  source: exerciseSource,
  lastReviewed: opt(isoDate),
});

/** A theme with one of its own colours. */
const look: Check = (v, p) => {
  const e = obj({ theme: oneOf(...Object.keys(LOOKS)), colour: str, fixed: opt(isTrue) })(v, p);
  if (e) return e;
  const { theme, colour } = v as { theme: keyof typeof LOOKS; colour: string };
  return oneOf(...LOOKS[theme])(colour, `${p}.colour`);
};

/** A goal for a year or for a number (#230): the check picks the schema by `kind`. */
const collectGoals: Record<string, Check> = {
  year: obj({
    id: nonEmpty,
    kind: str,
    year: wholeFrom1,
    unit: oneOf(...YEAR_UNITS),
    target: wholeFrom1,
    categories: opt(arr(nonEmpty)),
    activityTypeIds: opt(arr(nonEmpty)),
  }),
  number: obj({ id: nonEmpty, kind: str, exerciseId: nonEmpty, target: wholeFrom1, since: isoDate }),
  total: obj({
    id: nonEmpty,
    kind: str,
    unit: oneOf(...YEAR_UNITS),
    target: wholeFrom1,
    since: isoDate,
    categories: opt(arr(nonEmpty)),
    activityTypeIds: opt(arr(nonEmpty)),
  }),
};
const collectGoal: Check = (v, p) => {
  const kind = v && typeof v === 'object' ? (v as Record<string, unknown>).kind : undefined;
  const check = typeof kind === 'string' && Object.hasOwn(collectGoals, kind) ? collectGoals[kind] : undefined;
  return check ? check(v, p) : fail(`${p}.kind`, 'expected one of year, number, total');
};

const bigGoal = obj({
  name: opt(nonEmpty),
  activityTypeId: nonEmpty,
  distanceKm: positive,
  date: isoDate,
  from: obj({ distanceKm: positive, durationMin: positive }),
  since: isoDate,
});
const songBase = { id: nonEmpty, kind: str, mine: opt(isTrue) };
/** A small goal of a set list (#347): the check picks the schema by `kind`. */
const songs: Record<string, Check> = {
  total: obj({
    ...songBase,
    target: wholeFrom1,
    unit: oneOf(...SONG_UNITS),
    exerciseId: opt(nonEmpty),
    activityTypeId: opt(nonEmpty),
  }),
  once: obj({ ...songBase, target: positive, activityTypeId: nonEmpty }),
  weeks: obj({
    ...songBase,
    target: wholeFrom1,
    per: opt(wholeFrom1),
    both: opt(isTrue),
    activityTypeId: opt(nonEmpty),
  }),
  step: obj({ ...songBase, stepId: nonEmpty }),
  own: obj({ ...songBase, text: nonEmpty, doneOn: opt(isoDate) }),
};
const song: Check = (v, p) => {
  const kind = v && typeof v === 'object' ? (v as Record<string, unknown>).kind : undefined;
  const check = typeof kind === 'string' && Object.hasOwn(songs, kind) ? songs[kind] : undefined;
  return check ? check(v, p) : fail(`${p}.kind`, `expected one of ${SONG_KINDS.join(', ')}`);
};

const aimShape = {
  id: nonEmpty,
  kind: oneOf(...AIM_KINDS),
  since: isoDate,
  name: opt(nonEmpty),
  until: opt(isoDate),
  with: opt(nonEmpty),
  lookAgainOn: opt(isoDate),
  lookedOn: opt(isoDate),
  went: opt(oneOf(...AIM_WENT)),
  activityTypeId: opt(nonEmpty),
  journeyId: opt(nonEmpty),
  collectId: opt(nonEmpty),
  songs: opt(arr(song)),
  bigGoal: opt(bigGoal),
};

const windows = arr(obj({ day: weekday, from: hhmm, to: hhmm, workBreak: opt(isTrue) }));

/** One schema per exported table. Keep in sync with core/model/types.ts (db.test.ts checks the table list). */
/** A set belongs to a block or (micro set, #107) to an exercise, never both; a test is a micro set with reps. */
/** A workout set has repetitions or seconds, exactly one of the two. */
const workoutSetShape = (r: Record<string, unknown>, p: string): string | null =>
  (r.reps === undefined) === (r.seconds === undefined) ? fail(p, 'expected reps or seconds') : ok;

const practiceSetShape = (r: Record<string, unknown>, p: string): string | null => {
  if ((r.blockId === undefined) === (r.exerciseId === undefined)) return fail(p, 'expected a blockId or an exerciseId');
  if (r.reps !== undefined && r.seconds !== undefined) return fail(p, 'expected reps or seconds, not both');
  if (r.seconds !== undefined && r.exerciseId === undefined) return fail(`${p}.seconds`, 'seconds need an exercise');
  if (r.test && (r.exerciseId === undefined || (r.reps ?? r.seconds) === undefined))
    return fail(`${p}.test`, 'a test needs an exercise and reps or seconds');
  return ok;
};

export const TABLE_SCHEMAS: Record<string, Check> = {
  households: obj({
    id: nonEmpty,
    name: str,
    memberIds: arr(nonEmpty),
    sharedGoals: arr(goal),
    gameMode: oneOf('off', 'solo', 'cooperative', 'competitive'),
    gear: opt(arr(oneOf(...HOME_GEAR))),
  }),
  profiles: obj({
    id: nonEmpty,
    householdId: nonEmpty,
    name: str,
    lang: oneOf('de', 'en'),
    level: oneOf('beginner', 'intermediate', 'advanced'),
    goals: arr(goal),
    goalHistory: opt(arr(obj({ week: isoDate, before: arr(goal) }))),
    parkedGoals: opt(arr(goal)),
    hobbies: arr(nonEmpty),
    hobbyHistory: opt(arr(obj({ week: isoDate, before: arr(nonEmpty) }))),
    activityMix: opt(arr(obj({ activityTypeId: nonEmpty, amount: oneOf(...MIX_AMOUNTS) }))),
    ridesInDark: opt(bool),
    style: opt(oneOf(...PLAN_STYLES)),
    adventures: opt(
      arr(obj({ storyId: nonEmpty, startedAt: nonEmpty, at: whole, picks: arr(nonEmpty), resting: opt(isTrue) })),
    ),
    fixedDates: opt(
      arr(
        obj({
          id: nonEmpty,
          activityTypeId: nonEmpty,
          day: oneOf(1, 2, 3, 4, 5, 6, 7),
          time: hhmm,
          durationMin: positive,
          with: opt(nonEmpty),
        }),
      ),
    ),
    bigGoal: opt(bigGoal),
    collectGoals: opt(arr(collectGoal)),
    aim: opt(obj(aimShape)),
    waitingAims: opt(arr(obj(aimShape))),
    pastAims: opt(arr(obj({ ...aimShape, endedOn: isoDate, collectGoal: opt(collectGoal) }))),
    regulars: opt(arr(obj({ id: nonEmpty, activityTypeId: nonEmpty, days: arr(weekday), durationMin: positive }))),
    otherWeeks: opt(
      arr(
        obj({
          week: isoDate,
          lighter: opt(oneOf(true, 'some')),
          days: arr(obj({ day: weekday, away: opt(isTrue), windows })),
        }),
      ),
    ),
    limitations: arr(obj({ tag: str, note: opt(str) })),
    game: obj({ enabled: bool, weeklyMaxSessions: opt(num) }),
    preferredSessionMin: opt(positive),
    restSec: opt(wholeFrom1),
    autoPlan: opt(bool),
    pausedUntil: opt(isoDate),
    sickSince: opt(isoDate),
    pauses: opt(arr(obj({ from: isoDate, to: isoDate }))),
    health: opt(obj({ checkedOn: isoDate, flagged: bool, clearedOn: opt(isoDate) })),
    genre: opt(oneOf(...GENRES)),
    humour: opt(oneOf(...HUMOURS)),
    audience: opt(bool),
    look: opt(look),
    patternAnswers: opt(arr(obj({ id: nonEmpty, answer: oneOf('use', 'no') }))),
    remixes: opt(
      arr(obj({ on: isoDate, direction: oneOf(...REMIX_DIRECTIONS, 'later'), activityTypeId: opt(nonEmpty) })),
    ),
    restDays: opt(arr(isoDate)),
  }),
  activityTypes: obj({
    id: nonEmpty,
    name: text,
    category: oneOf(...ACTIVITY_CATEGORIES),
    met: num,
    compendium: opt(obj({ code: str, met: num, description: str })),
    setting: oneOf('indoor', 'outdoor', 'both'),
    muscleGroups: opt(arr(str)),
    muscleGroupsSource: opt(obj({ title: str, url: httpsUrl, confidence, lastReviewed: isoDate })),
    impact: opt(oneOf('low', 'medium', 'high')),
    suggest: opt(oneOf('liked', 'never')),
    mapping: obj({
      healthConnect: opt(str),
      healthKit: opt(str),
      fit: opt(obj({ sport: str, subSport: str })),
    }),
    mappingNote: opt(str),
    sources: opt(arr(source)),
    confidence: opt(confidence),
    lastReviewed: opt(isoDate),
  }),
  programmes: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    name: str,
    connectorId: opt(str),
    daysPerWeek: num,
    typicalSessions: arr(
      obj({
        name: opt(nonEmpty),
        exerciseIds: opt(arr(nonEmpty)),
        note: opt(nonEmpty),
        activityTypeId: nonEmpty,
        durationMin: positive,
        equipment: arr(str),
        placeIds: opt(arr(nonEmpty)),
      }),
    ),
    weekdays: opt(arr(weekday)),
  }),
  memberships: obj({
    id: nonEmpty,
    provider: str,
    tier: opt(str),
    ownerProfileId: nonEmpty,
    linkedToMembershipId: opt(nonEmpty),
    monthlyCostShareEur: opt(num),
    dailyCheckInLimit: opt(num),
    monthlyCheckInLimit: opt(num),
    monthlyCheckInLimitFrom: opt(isoDate),
  }),
  places: obj({
    id: nonEmpty,
    name: str,
    kind: oneOf('partner', 'own', 'outdoor', 'home'),
    membershipIds: arr(nonEmpty),
    address: opt(str),
    categories: arr(str),
    equipment: arr(str),
    openingHours: opt(arr(obj({ day: weekday, from: hhmm, to: hhmm }))),
    bookingUrl: opt(httpsUrl),
    singleVisitPriceEur: opt(num),
    travelMin: opt(num),
    fromWorkMin: opt(num),
    monthlyVisitLimit: opt(num),
  }),
  availability: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    windows,
    busy: arr(obj({ start: isoDateTime, end: isoDateTime, source: str })),
  }),
  plannedSessions: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    activityTypeId: nonEmpty,
    placeId: opt(nonEmpty),
    programmeId: opt(nonEmpty),
    start: isoDateTime,
    durationMin: num,
    distanceKm: opt(positive),
    effort: opt(oneOf(...EFFORTS)),
    why: text,
    status: oneOf('proposed', 'accepted', 'done', 'missed', 'moved', 'skipped'),
    withProfileIds: opt(arr(nonEmpty)),
    workout: opt(
      obj({
        templateId: nonEmpty,
        exerciseIds: arr(nonEmpty),
        reps: opt(arr(wholeFrom1)),
        rounds: opt(wholeFrom1),
        swapped: opt(arr(nonEmpty)),
        run: opt(obj({ week: wholeFrom1, turn: wholeFrom1 })),
      }),
    ),
    planDay: opt(obj({ name: nonEmpty, note: opt(nonEmpty) })),
    coachId: opt(nonEmpty),
    booking: opt(obj({ name: opt(nonEmpty), cancelBy: opt(isoDateTime) })),
    meet: opt(
      obj({ asked: opt(oneOf(true)), times: opt(arr(isoDateTime)), with: opt(nonEmpty), where: opt(nonEmpty) }),
    ),
  }),
  loggedActivities: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    activityTypeId: nonEmpty,
    start: isoDateTime,
    durationMin: num,
    distanceKm: opt(positive),
    source: str,
    sourceRef: opt(str),
    device: opt(str),
    placeId: opt(nonEmpty),
    load: opt(num),
    plannedSessionId: opt(nonEmpty),
    mergedIntoId: opt(nonEmpty),
    micro: opt(isTrue),
  }),
  quests: obj({
    id: nonEmpty,
    profileId: opt(nonEmpty),
    householdId: opt(nonEmpty),
    title: text,
    from: isoDate,
    to: isoDate,
    target: num,
    progress: num,
    ruleId: opt(nonEmpty),
  }),
  badges: obj({ id: nonEmpty, profileId: nonEmpty, key: str, earnedAt: isoDateTime }),
  customExercises: exerciseRow,
  practiceBlocks: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    exerciseId: nonEmpty,
    startOn: isoDate,
    weeks: wholeFrom1,
    weekdays: arr(weekday),
    setsPerDay: wholeFrom1,
    test: practiceTest,
    retest: opt(practiceTest),
    endedOn: opt(isoDate),
  }),
  practiceSets: (v, p) =>
    obj({
      id: nonEmpty,
      blockId: opt(nonEmpty),
      exerciseId: opt(nonEmpty),
      profileId: nonEmpty,
      at: isoDateTime,
      reps: opt(wholeFrom1),
      seconds: opt(wholeFrom1),
      source: nonEmpty,
      test: opt(isTrue),
    })(v, p) ?? practiceSetShape(v as Record<string, unknown>, p),
  workoutSets: (v, p) =>
    obj({
      id: nonEmpty,
      profileId: nonEmpty,
      sessionId: nonEmpty,
      exerciseId: nonEmpty,
      set: wholeFrom1,
      at: isoDateTime,
      reps: opt(wholeFrom1),
      seconds: opt(wholeFrom1),
      kg: opt(positive),
    })(v, p) ?? workoutSetShape(v as Record<string, unknown>, p),
  pathEnrollments: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    pathId: nonEmpty,
    startedOn: isoDate,
    endedOn: opt(isoDate),
    coopId: opt(nonEmpty),
    refresher: opt(obj({ stepId: nonEmpty, startedOn: isoDate })),
  }),
  journeyRuns: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    journeyId: nonEmpty,
    startedOn: isoDate,
    knownStepIds: opt(arr(nonEmpty)),
    branchId: opt(nonEmpty),
    resting: opt(bool),
    mark: opt(wholeFrom1),
  }),
  plannedSnacks: (v, p) => {
    const e = obj({
      id: nonEmpty,
      profileId: nonEmpty,
      exerciseId: opt(nonEmpty),
      routineId: opt(nonEmpty),
      on: isoDate,
      journeyId: opt(nonEmpty),
      part: opt(oneOf(...SNACK_PARTS)),
    })(v, p);
    if (e) return e;
    const r = v as Record<string, unknown>;
    if ((r.exerciseId === undefined) === (r.routineId === undefined))
      return fail(p, 'expected an exerciseId or a routineId');
    return r.routineId !== undefined && r.journeyId !== undefined ? fail(p, 'a break has no journey') : ok;
  },
  xpEvents: obj({
    id: nonEmpty,
    profileId: nonEmpty,
    loggedActivityId: opt(nonEmpty),
    at: isoDateTime,
    xp: num,
    reason: str,
  }),
};

/** First problem in a table's rows, or null. */
export function validateRows(table: string, rows: unknown[]): string | null {
  const schema = Object.hasOwn(TABLE_SCHEMAS, table) ? TABLE_SCHEMAS[table] : undefined;
  if (!schema) return `${table}: unknown table`;
  for (const [i, row] of rows.entries()) {
    const e = schema(row, `${table}[${i}]`);
    if (e) return e;
  }
  return null;
}
