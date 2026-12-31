import type { Id } from '../core/index.ts';
import type { DayLook } from './components/ui/DayMark.tsx';
import type { Cover } from './components/ui/RecordCover.tsx';

/** What a day of the week says: a session (then with its `name`), or what is possible. */
export interface DayLine {
  text: string;
  name?: string;
  /** The row it stands in: all variations of a sport share one. Its `name` without it. */
  record?: string;
  /** When and how long, or that it is done; the rest of `text` next to the name. */
  info?: string;
  look: DayLook;
  /** The same picture as everywhere else in the app (#339). */
  cover?: Cover;
  activityTypeId?: Id;
  /** The routine it belongs to (#345). */
  routine?: string;
  /** A short exercise or break: small next to the sessions. */
  small?: boolean;
  /** Practises the skill being learned. */
  skill?: boolean;
}

/** One record of the week with its row of pads. */
export interface Lane {
  name: string;
  lines: DayLine[];
}

/** Rows that fit on a phone; what comes after them shares the last one. */
const MAX_ROWS = 8;
/** The records of the week, sessions first, then what is short. */
export function lanesOf(days: readonly { lines: DayLine[] }[], more: string): Lane[] {
  const all = days.flatMap((d) => d.lines.filter((l) => l.name));
  const sorted = [...all.filter((l) => !l.small), ...all.filter((l) => l.small)];
  const rowOf = (l: DayLine) => l.record ?? l.name!;
  const lanes = [...new Set(sorted.map(rowOf))].map((name) => ({
    name,
    lines: sorted.filter((l) => rowOf(l) === name),
  }));
  if (lanes.length <= MAX_ROWS) return lanes;
  const own = lanes.slice(0, MAX_ROWS - 1);
  return [...own, { name: more, lines: lanes.slice(MAX_ROWS - 1).flatMap((l) => l.lines) }];
}

/** Which variations a row holds, when they say more than the row's own name. */
export const kindsOf = (lane: Lane): string[] =>
  [...new Set(lane.lines.map((l) => l.name!))].filter((name) => name !== lane.name);
