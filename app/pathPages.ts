/** The pages behind "Pfad": each part has room of its own, the Pfad itself stays a short overview (#139). */
export const PATH_HASH = '#/pfad';
export const JOURNEY_HASH = '#/reise';
export const RHYTHM_HASH = '#/rhythmus';
export const BLOCK_HASH = '#/block';

/** The Übungsblock page with an exercise already chosen, e.g. a journey's current step. */
export const blockHash = (exerciseId: string) => `${BLOCK_HASH}/${encodeURIComponent(exerciseId)}`;
/** The pages of the skills and the routines with one of them already shown. */
export const journeyHash = (journeyId: string) => `${JOURNEY_HASH}/${encodeURIComponent(journeyId)}`;
export const rhythmHash = (pathId: string) => `${RHYTHM_HASH}/${encodeURIComponent(pathId)}`;

/** The id in "#/block/push-up" or "#/reise/bridge", or undefined. */
export function pathIdFromHash(hash: string): string | undefined {
  const base = [PATH_HASH, BLOCK_HASH, JOURNEY_HASH, RHYTHM_HASH].find((b) => hash.startsWith(`${b}/`));
  if (!base) return undefined;
  try {
    return decodeURIComponent(hash.slice(base.length + 1)) || undefined;
  } catch {
    return undefined;
  }
}
/** "Entdecken" with one pad of the mixer already chosen, e.g. a goal that was just set. */
export const padHash = (padId: string) => `${PATH_HASH}/${encodeURIComponent(padId)}`;

const isPart = (base: string) => (hash: string) => hash === base || hash.startsWith(`${base}/`);
export const isBlockHash = isPart(BLOCK_HASH);
export const isJourneyHash = isPart(JOURNEY_HASH);
export const isRhythmHash = isPart(RHYTHM_HASH);
export const isPathHash = isPart(PATH_HASH);
