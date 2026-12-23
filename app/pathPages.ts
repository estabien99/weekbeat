/** The pages behind "Pfad": each part has room of its own, the Pfad itself stays a short overview (#139). */
export const PATH_HASH = '#/pfad';
export const JOURNEY_HASH = '#/reise';
export const RHYTHM_HASH = '#/rhythmus';
export const BLOCK_HASH = '#/block';

/** The Übungsblock page with an exercise already chosen, e.g. a journey's current step. */
export const blockHash = (exerciseId: string) => `${BLOCK_HASH}/${encodeURIComponent(exerciseId)}`;

/** The exercise in "#/block/push-up", or undefined; `isBlockHash` also accepts the page without one. */
export function blockExerciseFromHash(hash: string): string | undefined {
  if (!hash.startsWith(`${BLOCK_HASH}/`)) return undefined;
  try {
    return decodeURIComponent(hash.slice(BLOCK_HASH.length + 1)) || undefined;
  } catch {
    return undefined;
  }
}
export const isBlockHash = (hash: string) => hash === BLOCK_HASH || hash.startsWith(`${BLOCK_HASH}/`);
