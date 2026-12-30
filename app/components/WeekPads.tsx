import { useTranslation } from 'react-i18next';
import { DayMark, type DayLook } from './ui/DayMark.tsx';

/** What a day of the week says: a session (then with its `name`), or what is possible. */
export interface DayLine {
  text: string;
  name?: string;
  /** When and how long, or that it is done; the rest of `text` next to the name. */
  info?: string;
  look: DayLook;
}

/** Rows that fit on a phone; what comes after them shares the last one. */
const MAX_ROWS = 6;
/** Below the days, every activity has a line for its name and one for its pads. */
const padRow = (row: number) => row * 2 + 3;
const ORDER: DayLook[] = ['none', 'possible', 'planned', 'open', 'done'];

/**
 * The week as a drum pattern: a row of pads for every activity, a column for every day. A day is one button, and says
 * the same in words as the rows of the other looks.
 */
export function WeekPads({
  days,
  selected,
  onPick,
}: {
  days: { iso: string; isToday: boolean; short: string; long: string; free: boolean; lines: DayLine[] }[];
  selected: string;
  onPick: (iso: string) => void;
}) {
  const { t } = useTranslation();
  const names = [...new Set(days.flatMap((d) => d.lines.flatMap((l) => l.name ?? [])))];
  const shared = names.length > MAX_ROWS;
  const own = shared ? names.slice(0, MAX_ROWS - 1) : names;
  const rows = shared ? [...own, t('week.padsMore')] : own.length > 0 ? own : [t('week.padsNone')];
  const lookOf = (lines: DayLine[], row: number): DayLook | undefined =>
    lines
      .filter((l) => l.name && (row < own.length ? l.name === own[row] : !own.includes(l.name)))
      .map((l) => l.look)
      .sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a))[0];
  return (
    <ol
      className="week-pads"
      aria-label={t('week.days')}
      style={{ gridTemplateRows: `auto repeat(${rows.length * 2}, auto)` }}
    >
      {days.map((d, col) => (
        <li key={d.iso} className={d.isToday ? 'now' : undefined} style={{ gridColumn: col + 1 }}>
          <button
            type="button"
            className={d.isToday ? 'strip-day today' : 'strip-day'}
            aria-pressed={d.iso === selected}
            aria-current={d.isToday ? 'date' : undefined}
            onClick={() => onPick(d.iso)}
          >
            <span className="strip-name" aria-hidden="true">
              <span>{d.short}</span>
            </span>
            {rows.map((_, row) => {
              const look = lookOf(d.lines, row);
              return look ? (
                <span key={row} className="pad" style={{ gridRow: padRow(row) }}>
                  <DayMark look={look} />
                </span>
              ) : (
                <span key={row} className="pad" style={{ gridRow: padRow(row) }}>
                  <span className={`day-mark ${d.free ? 'free' : 'off'}`} aria-hidden="true" />
                </span>
              );
            })}
            <span className="sr-only">
              {d.long}
              {d.lines.map((l) => l.text).join(', ')}
            </span>
          </button>
        </li>
      ))}
      {rows.map((name, row) => (
        <li key={name} className="pad-name" aria-hidden="true" style={{ gridRow: padRow(row) - 1 }}>
          {name}
        </li>
      ))}
    </ol>
  );
}
