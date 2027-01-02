import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  ActivityType,
  Availability,
  Badge,
  ConnectorState,
  Exercise,
  Household,
  LoggedActivity,
  Membership,
  JourneyRun,
  PathEnrollment,
  Place,
  PlannedSession,
  PlannedSnack,
  PracticeBlock,
  PracticeSet,
  Profile,
  Programme,
  Quest,
  StepPicture,
  StoredWeather,
  WorkoutSet,
  XPEvent,
} from './types.ts';
import { toIsoDate } from '../week.ts';
import { movePushUpPath } from './pushUpPath.ts';
import { validateRows } from './validate.ts';

/**
 * Local-first storage in IndexedDB. Nothing leaves the device unless a connector the user
 * enabled sends it. Knowledge rules are not stored here: they ship with the app (knowledge/).
 * Schema changes: add a new db.version(n) block, never edit an old one.
 */
export class WeekbeatDB extends Dexie {
  households!: EntityTable<Household, 'id'>;
  profiles!: EntityTable<Profile, 'id'>;
  activityTypes!: EntityTable<ActivityType, 'id'>;
  programmes!: EntityTable<Programme, 'id'>;
  memberships!: EntityTable<Membership, 'id'>;
  places!: EntityTable<Place, 'id'>;
  availability!: EntityTable<Availability, 'id'>;
  plannedSessions!: EntityTable<PlannedSession, 'id'>;
  loggedActivities!: EntityTable<LoggedActivity, 'id'>;
  quests!: EntityTable<Quest, 'id'>;
  badges!: EntityTable<Badge, 'id'>;
  xpEvents!: EntityTable<XPEvent, 'id'>;
  /** Own exercises and imported pack entries. The curated library ships with the app (exercises/). */
  customExercises!: EntityTable<Exercise, 'id'>;
  /** Übungsblöcke and their sets (#66). */
  practiceBlocks!: EntityTable<PracticeBlock, 'id'>;
  practiceSets!: EntityTable<PracticeSet, 'id'>;
  /** Paths people walk; the path catalogue ships with the app (core/paths). */
  pathEnrollments!: EntityTable<PathEnrollment, 'id'>;
  journeyRuns!: EntityTable<JourneyRun, 'id'>;
  plannedSnacks!: EntityTable<PlannedSnack, 'id'>;
  /** What people managed in guided workouts (#230). */
  workoutSets!: EntityTable<WorkoutSet, 'id'>;
  /** Own pictures of journey steps; stay on the device, never exported. */
  stepPictures!: EntityTable<StepPicture, 'id'>;
  /** Connectors the household turned on and their settings; never exported (see EXPORT_TABLES). */
  connectors!: EntityTable<ConnectorState, 'id'>;
  /** The latest forecast per day for the weather location; a cache, never exported. */
  weather!: EntityTable<StoredWeather, 'date'>;

  constructor(name = 'weekbeat') {
    // Dexie's query cache now and then kept an old answer when two saves followed each other: the short exercise
    // just accepted stayed a proposal (#397). Live queries read the database itself instead.
    super(name, { cache: 'disabled' });
    this.version(1).stores({
      households: 'id',
      profiles: 'id, householdId',
      activityTypes: 'id, category',
      programmes: 'id, profileId',
      memberships: 'id, provider, ownerProfileId',
      places: 'id, kind, *membershipIds',
      availability: 'id, profileId',
      plannedSessions: 'id, profileId, start, status, [profileId+start]',
      loggedActivities: 'id, profileId, start, source, plannedSessionId, [profileId+start]',
      quests: 'id, profileId, householdId, to',
      badges: 'id, profileId, key',
      xpEvents: 'id, profileId, at',
    });
    this.version(2).stores({
      customExercises: 'id',
    });
    this.version(3).stores({
      practiceBlocks: 'id, profileId, startOn',
      practiceSets: 'id, blockId, profileId, at',
      pathEnrollments: 'id, profileId',
    });
    this.version(4).stores({
      connectors: 'id',
      weather: 'date',
    });
    this.version(5).stores({
      journeyRuns: 'id, profileId',
      plannedSnacks: 'id, profileId, on',
    });
    this.version(6)
      .stores({})
      .upgrade(async (tx) => {
        const runs = tx.table<JourneyRun>('journeyRuns');
        await runs.bulkPut((await runs.toArray()).map(keepDirection));
      });
    this.version(7).stores({
      stepPictures: 'id, profileId',
    });
    this.version(8)
      .stores({})
      .upgrade((tx) => intoJourney((name) => tx.table(name)));
    this.version(9).stores({
      workoutSets: 'id, profileId',
    });
  }
}

/**
 * Journeys that got a fork (#139): the steps before it and the direction that holds the steps which followed until
 * then. Fixed history for old data; new forks need no entry unless they split a journey people already walk.
 */
const FORKED: Record<string, { before: string[]; branchId: string }> = {
  'push-up': { before: ['incline-push-up', 'knee-push-up', 'push-up'], branchId: 'power' },
  squat: { before: ['chair-squat', 'prisoner-squat', 'split-squat'], branchId: 'one-leg' },
  'forward-fold': { before: ['lying-hamstring-stretch', 'elephant-walk'], branchId: 'toes' },
};

/** Whoever already knew every step before the fork had the next one open: it stays open, the fork closes nothing. */
function keepDirection(run: JourneyRun): JourneyRun {
  const fork = FORKED[run.journeyId];
  return fork && !run.branchId && fork.before.every((id) => run.knownStepIds?.includes(id))
    ? { ...run, branchId: fork.branchId }
    : run;
}

/** Moves everyone's push-up path into the push-up journey (#177), in stored data and in older export files. */
async function intoJourney(table: (name: string) => Table): Promise<void> {
  const moved = movePushUpPath(
    {
      profiles: (await table('profiles').toArray()) as Profile[],
      enrollments: (await table('pathEnrollments').toArray()) as PathEnrollment[],
      runs: (await table('journeyRuns').toArray()) as JourneyRun[],
      blocks: (await table('practiceBlocks').toArray()) as PracticeBlock[],
      sets: (await table('practiceSets').toArray()) as PracticeSet[],
    },
    toIsoDate(new Date()),
  );
  await table('pathEnrollments').bulkPut([...moved.enrollments]);
  await table('journeyRuns').bulkPut([...moved.runs]);
}

export const EXPORT_FORMAT = 'weekbeat-export';
/**
 * 2: adds customExercises; 3: adds practiceBlocks, practiceSets, pathEnrollments; 4: logs may carry `device` (#128).
 * 5: profiles may carry `activityMix` and `ridesInDark`, windows `workBreak`, places `fromWorkMin` (#134).
 * 6: adds journeyRuns and plannedSnacks, practice sets may carry `seconds` (#139).
 * 7: journey runs may carry `branchId` (#139).
 * 8: profiles may carry `genre` (#139).
 * 9: the push-up path is part of the push-up journey (#177); older files are moved over on import.
 * 10: planned sessions may carry `coachId` (#155).
 * 11: profiles may carry `humour`, `patternAnswers` and `remixes` (#138).
 * 12: profiles may carry `goalHistory` (#190).
 * 13: households may carry `gear` (gear at home).
 * 14: planned sessions may carry `booking` (#203).
 * 15: goals may count kilometres or certain activities and carry `lead`, profiles `style`, sessions and logs
 *     `distanceKm` (#210).
 * 16: kilometre goals may carry `usual`, the person's usual round, profiles `parkedGoals` (#210).
 * 17: profiles may carry `adventures` (#218).
 * 18: profiles may carry `fixedDates` (#230).
 * 19: profiles may carry `otherWeeks` (#230).
 * 20: profiles may carry a `look`.
 * 22: profiles may carry `bigGoal`, planned sessions `effort` (#230).
 * 24: programme sessions may carry `name`, `exerciseIds` and `note`, planned sessions `planDay` (#230).
 * 25: weeks in `otherWeeks` may be `some` lighter (#230).
 * 26: planned sessions may carry `meet`, fixed dates `with` (#230).
 * 27: profiles may carry `collectGoals` (#230).
 * 28: profiles may carry `aim`, `waitingAims`, `pastAims` and `regulars`, `collectGoals` a `total`, planned snacks
 *     `part` and, instead of an exercise, a `routineId` (#288).
 * 29: adds workoutSets, profiles may carry `restSec` (#230).
 * 30: a `meet` may carry `times`, the ones a friend can choose from (#230).
 * 31: goals that are over may carry `collectGoal`, the number they counted (#322).
 * 32: goals may carry `songs` (#347).
 * 33: workouts of planned sessions may carry `reps` and `rounds` (#349).
 * 34: workouts of planned sessions may carry `swapped` (#357).
 * 35: profiles may carry `hobbyHistory` (#373).
 * 36: profiles may carry `sickSince` (#388).
 * 37: profiles may carry `audience` (#395).
 * Older files still import.
 */
export const EXPORT_VERSION = 37;

/**
 * The only tables that go into an export file. Explicit on purpose: a new table (e.g. connector settings with
 * API keys) is never exported unless it is added here, and its schema must exist in validate.ts.
 */
export const EXPORT_TABLES = [
  'households',
  'profiles',
  'activityTypes',
  'programmes',
  'memberships',
  'places',
  'availability',
  'plannedSessions',
  'loggedActivities',
  'quests',
  'badges',
  'xpEvents',
  'customExercises',
  'practiceBlocks',
  'practiceSets',
  'pathEnrollments',
  'journeyRuns',
  'plannedSnacks',
  'workoutSets',
] as const;

const isSupportedVersion = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= EXPORT_VERSION;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

/** Whole database as one JSON-serialisable object (export/import principle). */
export async function exportAll(db: WeekbeatDB): Promise<ExportFile> {
  const tables: Record<string, unknown[]> = {};
  for (const name of EXPORT_TABLES) tables[name] = await db.table(name).toArray();
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), tables };
}

/**
 * Replaces the exported tables with an export file. Everything is checked before anything is written:
 * unknown tables and any invalid row reject the whole file.
 */
export async function importAll(db: WeekbeatDB, file: ExportFile): Promise<void> {
  checkFile(file);
  const tables = EXPORT_TABLES.map((name) => db.table(name));
  await db.transaction('rw', [...tables, db.stepPictures], async () => {
    for (const table of tables) {
      await table.clear();
      const rows = file.tables[table.name];
      if (!rows?.length) continue;
      const old = table.name === 'journeyRuns' && file.version < 7;
      await table.bulkAdd(old ? (rows as JourneyRun[]).map(keepDirection) : rows);
    }
    if (file.version < 9) await intoJourney((name) => db.table(name));
    // Pictures are not in the file: those of people who are still here stay, nobody else's are left behind.
    const people = await db.profiles.toCollection().primaryKeys();
    await db.stepPictures.where('profileId').noneOf(people).delete();
  });
}

function checkFile(file: ExportFile): void {
  if (!file || typeof file !== 'object' || file.format !== EXPORT_FORMAT) {
    throw new ImportError('not-weekbeat', 'Not a Weekbeat export file');
  }
  if (!isSupportedVersion(file.version)) {
    throw new ImportError('too-new', `Export version ${String(file.version)} is not supported by this app`);
  }
  if (!file.tables || typeof file.tables !== 'object' || Array.isArray(file.tables)) {
    throw new ImportError('not-weekbeat', 'Not a Weekbeat export file');
  }
  const allowed = new Set<string>(EXPORT_TABLES);
  const unknown = Object.keys(file.tables).filter((n) => !allowed.has(n));
  if (unknown.length) throw new ImportError('bad-table', `Unknown tables in export: ${unknown.join(', ')}`);
  for (const [name, rows] of Object.entries(file.tables)) {
    if (!Array.isArray(rows)) throw new ImportError('bad-table', `Table ${name} is not a list`);
    const problem = validateRows(name, rows);
    if (problem) throw new ImportError('bad-table', problem);
  }
}

export class ImportError extends Error {
  constructor(
    public readonly reason: 'not-json' | 'not-weekbeat' | 'too-new' | 'bad-table',
    message: string,
  ) {
    super(message);
    this.name = 'ImportError';
  }
}

/** Parses and checks an export file's text before anything is written. */
export function parseExportFile(text: string): ExportFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('not-json', 'File is not valid JSON');
  }
  checkFile(data as ExportFile);
  return data as ExportFile;
}

/** What an export file holds, for the import preview (counts only, no content). */
export interface ExportSummary {
  people: number;
  planned: number;
  logged: number;
  places: number;
}

export function summarizeExport(file: ExportFile): ExportSummary {
  const n = (table: (typeof EXPORT_TABLES)[number]) => file.tables[table]?.length ?? 0;
  return { people: n('profiles'), planned: n('plannedSessions'), logged: n('loggedActivities'), places: n('places') };
}

/** File name for an export, e.g. weekbeat-2026-11-22.json (local date). */
export function exportFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `weekbeat-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
