import { isoWeekday, toIsoDate, weekOf, type Instrument, type TrackNote } from '../core/index.ts';

export const SUNDAY_HASH = '#/sonntag';
/** The week tab opened on the coming week with its proposal, to adjust by hand. */
export const SUGGEST_HASH = '#/woche/vorschlag';
/** The week with "This week is different" open (#230). */
export const OTHER_HASH = '#/woche/anders';

export interface WeekChange {
  /** Monday of the week to look back at. */
  closing: string;
  /** Monday of the week to plan. */
  coming: string;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The week change (#191) is there on Sundays and, for whoever had better things to do, on Mondays. */
export function weekChange(now: Date): WeekChange | undefined {
  const day = isoWeekday(now);
  if (day !== 7 && day !== 1) return undefined;
  const monday = weekOf(now)[0]!;
  const closing = day === 7 ? monday : addDays(monday, -7);
  return { closing: toIsoDate(closing), coming: toIsoDate(addDays(closing, 7)) };
}

export interface SongStory {
  /** Heard most; nothing when several are level, or when there is only one note. */
  loudest?: Instrument;
  /** The day (0 = Monday) with the most, if one day has more than one note and more than any other. */
  fullest?: number;
  /** Days without a note. */
  quiet: number;
}

/** What there is to say about a week's song: facts only, no score. */
export function songStory(notes: readonly Pick<TrackNote, 'day' | 'instrument'>[]): SongStory {
  const top = <K>(keys: K[]): K | undefined => {
    const counts = new Map<K, number>();
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
    return first && first[1] > 1 && first[1] > (second?.[1] ?? 0) ? first[0] : undefined;
  };
  const loudest = top(notes.map((n) => n.instrument));
  const fullest = top(notes.map((n) => n.day));
  return {
    ...(loudest ? { loudest } : {}),
    ...(fullest === undefined ? {} : { fullest }),
    quiet: 7 - new Set(notes.map((n) => n.day)).size,
  };
}
