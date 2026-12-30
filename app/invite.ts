import { NAME_MAX, WHERE_MAX, type Id, type IsoDateTime } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { TIMES_MAX } from './meetTimes.ts';

/**
 * An invitation (#230) travels in a link and nowhere else: everything stands after the `#`, which browsers never send
 * to a server. Whoever has the link can read it, so it holds only what the message says as well.
 */
export interface Invite {
  activityTypeId: Id;
  /** Local times to choose from, YYYY-MM-DDTHH:mm: one, or a few. */
  starts: IsoDateTime[];
  durationMin: number;
  where?: string;
  /** First name of the one who asks, if they want. */
  from?: string;
}

export const INVITE_HASH = '#/einladung';
/** Where the web app lives: links from the Android app need an address a browser can open. */
const WEB_APP = 'https://estabien99.github.io/weekbeat/';
/** Longer is no training date, but a broken or made-up link. */
const LONGEST_MIN = 24 * 60;

const appUrl = () =>
  import.meta.env.VITE_NATIVE === '1' ? WEB_APP : `${window.location.origin}${window.location.pathname}`;

export function inviteLink(i: Invite, base = appUrl()): string {
  // Older versions of the app read the first time only.
  const q = new URLSearchParams([
    ['a', i.activityTypeId],
    ...i.starts.map((s) => ['t', s.slice(0, 16)]),
    ['d', String(i.durationMin)],
  ]);
  if (i.where) q.set('o', i.where);
  if (i.from) q.set('n', i.from);
  return `${base}${INVITE_HASH}?${q.toString()}`;
}

/** One line of plain text: no control or direction characters, which could make a page read differently than it is. */
const line = (s: string | null, max: number): string | undefined =>
  s
    ?.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim() || undefined;

const isDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s)) return false;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const at = new Date(Date.UTC(y!, m! - 1, d!));
  return at.getUTCMonth() === m! - 1 && at.getUTCDate() === d;
};

/** Reads an invitation from a hash. Anyone can write such a link, so whatever is not exactly right is no invitation. */
export function inviteFromHash(hash: string): Invite | undefined {
  if (!hash.startsWith(`${INVITE_HASH}?`)) return undefined;
  const q = new URLSearchParams(hash.slice(INVITE_HASH.length + 1));
  const [activityTypeId, d] = [q.get('a'), q.get('d')];
  const starts = [...new Set(q.getAll('t'))].sort();
  if (!activityTypeId || !activityCatalogue.some((a) => a.id === activityTypeId)) return undefined;
  if (starts.length < 1 || starts.length > TIMES_MAX || !starts.every(isDate)) return undefined;
  if (!d || !/^\d{1,4}$/.test(d)) return undefined;
  const durationMin = Number(d);
  if (durationMin < 1 || durationMin > LONGEST_MIN) return undefined;
  const [where, from] = [line(q.get('o'), WHERE_MAX), line(q.get('n'), NAME_MAX)];
  return { activityTypeId, starts, durationMin, ...(where ? { where } : {}), ...(from ? { from } : {}) };
}

/** The invitation in a pasted message, as the hash of its page; undefined without one. */
export function inviteInText(text: string): string | undefined {
  const at = text.indexOf(`${INVITE_HASH}?`);
  if (at < 0) return undefined;
  const hash = text.slice(at).split(/\s/)[0]!;
  return inviteFromHash(hash) && hash;
}
