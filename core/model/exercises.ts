import type { WeekbeatDB } from './db.ts';
import type { Equipment, Exercise, ExerciseCategory, Id, MuscleGroup } from './types.ts';
import { exerciseRow } from './validate.ts';

/** Something to practise in the water (#230): only on days at the pool, never a quick set at home. */
export const inPool = (e: Pick<Exercise, 'equipment'> | undefined): boolean => !!e?.equipment.includes('pool');

export const PACK_FORMAT = 'weekbeat-exercise-pack';
export const PACK_VERSION = 1;
/** Upper bound for one pack file, so a huge file cannot fill the device. */
export const PACK_MAX_ENTRIES = 2000;
const OWN_PREFIX = 'own-';

/** What a person enters for an own exercise, in their own words and one language. */
export interface OwnExerciseInput {
  name: string;
  category: ExerciseCategory;
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
  equipment: Equipment[];
  steps?: string[];
  note?: string;
}

/** Builds an own exercise. The person writes in one language, so both language fields hold the same text. */
export function newOwnExercise(input: OwnExerciseInput, now: Date, createdBy?: Id, id?: Id): Exercise {
  const name = input.name.trim();
  const steps = (input.steps ?? []).map((s) => s.trim()).filter((s) => s !== '');
  const primary = [...new Set(input.primary)];
  const note = input.note?.trim();
  return {
    id: id ?? `${OWN_PREFIX}${crypto.randomUUID()}`,
    name: { de: name, en: name },
    steps: { de: steps, en: steps },
    category: input.category,
    primary,
    secondary: [...new Set(input.secondary ?? [])].filter((m) => !primary.includes(m)),
    equipment: input.equipment.length ? [...new Set(input.equipment)] : ['none'],
    ...(note ? { note } : {}),
    source: { kind: 'own', createdAt: now.toISOString(), ...(createdBy ? { createdBy } : {}) },
  };
}

/** Saves an own exercise after the same checks an import gets. Returns the problem, or null when saved. */
export async function saveOwnExercise(db: WeekbeatDB, e: Exercise): Promise<string | null> {
  if (e.source.kind !== 'own' || !e.id.startsWith(OWN_PREFIX)) return 'not an own exercise';
  const problem = exerciseRow(e, 'exercise');
  if (problem) return problem;
  await db.customExercises.put(e);
  return null;
}

export async function deleteCustomExercise(db: WeekbeatDB, id: Id): Promise<void> {
  await db.customExercises.delete(id);
}

/** Library first, then own and imported exercises; a stored row never replaces a library entry. */
export function allExercises(library: readonly Exercise[], custom: readonly Exercise[]): Exercise[] {
  const ids = new Set(library.map((e) => e.id));
  return [...library, ...custom.filter((e) => !ids.has(e.id))];
}

export interface ExercisePack {
  format: typeof PACK_FORMAT;
  version: number;
  name: string;
  exercises: Exercise[];
}

export class PackError extends Error {
  constructor(
    public readonly reason: 'not-json' | 'not-pack' | 'too-new' | 'bad-entry',
    message: string,
  ) {
    super(message);
    this.name = 'PackError';
  }
}

/** Freeletics T&C § 14: their exercises, workouts and plans are never imported. */
const isBlockedHost = (url: string | undefined) => {
  if (!url) return false;
  const host = new URL(url).hostname.toLowerCase();
  return host === 'freeletics.com' || host.endsWith('.freeletics.com');
};

/**
 * Parses and checks an exercise pack before anything is written: every entry must pass the row schema and carry
 * licence and attribution (no own entries), ids must be unique and must not reuse library or own ids, and
 * variant links must point to an entry in the pack or the library.
 */
export function parseExercisePack(text: string, libraryIds: ReadonlySet<Id>): ExercisePack {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new PackError('not-json', 'File is not valid JSON');
  }
  const pack = data as ExercisePack;
  if (!pack || typeof pack !== 'object' || pack.format !== PACK_FORMAT) {
    throw new PackError('not-pack', 'Not a Weekbeat exercise pack');
  }
  if (!Number.isInteger(pack.version) || pack.version < 1 || pack.version > PACK_VERSION) {
    throw new PackError('too-new', `Pack version ${String(pack.version)} is not supported by this app`);
  }
  if (typeof pack.name !== 'string' || pack.name.trim() === '' || !Array.isArray(pack.exercises)) {
    throw new PackError('not-pack', 'Not a Weekbeat exercise pack');
  }
  const unknownKeys = Object.keys(pack).filter((k) => !['format', 'version', 'name', 'exercises'].includes(k));
  if (unknownKeys.length) throw new PackError('not-pack', `Unknown fields: ${unknownKeys.join(', ')}`);
  if (pack.exercises.length === 0 || pack.exercises.length > PACK_MAX_ENTRIES) {
    throw new PackError('bad-entry', `A pack holds 1 to ${PACK_MAX_ENTRIES} exercises`);
  }

  const ids = new Set<Id>();
  for (const [i, e] of pack.exercises.entries()) {
    const path = `exercises[${i}]`;
    const problem = exerciseRow(e, path);
    if (problem) throw new PackError('bad-entry', problem);
    if (e.source.kind === 'own' || e.source.kind === 'weekbeat')
      throw new PackError('bad-entry', `${path}.source: needs licence and authors`);
    if (isBlockedHost(e.source.url)) throw new PackError('bad-entry', `${path}.source.url: not allowed`);
    if (e.id.startsWith(OWN_PREFIX) || libraryIds.has(e.id) || ids.has(e.id)) {
      throw new PackError('bad-entry', `${path}.id: already in use`);
    }
    ids.add(e.id);
  }
  for (const [i, e] of pack.exercises.entries()) {
    for (const v of [e.easierId, e.harderId, e.variantOf]) {
      if (v !== undefined && !ids.has(v) && !libraryIds.has(v)) {
        throw new PackError('bad-entry', `exercises[${i}]: unknown variant ${v}`);
      }
    }
  }
  return pack;
}

/** Adds or updates a pack's entries in one transaction (re-importing a pack updates it). */
export async function importExercisePack(db: WeekbeatDB, pack: ExercisePack): Promise<number> {
  await db.transaction('rw', db.customExercises, () => db.customExercises.bulkPut(pack.exercises));
  return pack.exercises.length;
}
