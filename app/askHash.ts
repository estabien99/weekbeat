import type { IsoDate, PlannedSession } from '../core/index.ts';

const ASK_HASH = '#/woche/fragen/';

/** The week with "Jemanden fragen" open for one planned session (#288). */
export const askHash = (s: Pick<PlannedSession, 'id' | 'start'>): string =>
  `${ASK_HASH}${s.start.slice(0, 10)}/${encodeURIComponent(s.id)}`;

const DAY_HASH = '#/woche/tag/';

/** The week with one day open (#288). */
export const dayHash = (day: IsoDate): string => DAY_HASH + day;
export const dayFromHash = (hash: string): IsoDate | undefined =>
  hash.startsWith(DAY_HASH) ? /^\d{4}-\d{2}-\d{2}$/.exec(hash.slice(DAY_HASH.length))?.[0] : undefined;

export function askFromHash(hash: string): { day: IsoDate; id: string } | undefined {
  const m = hash.startsWith(ASK_HASH) && /^(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(hash.slice(ASK_HASH.length));
  if (!m) return undefined;
  try {
    return { day: m[1]!, id: decodeURIComponent(m[2]!) };
  } catch {
    return undefined;
  }
}
