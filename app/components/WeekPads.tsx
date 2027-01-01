import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Instrument } from '../../core/index.ts';
import { kindsOf, lanesOf, type DayLine, type Lane } from '../lanes.ts';
import { shortName } from '../shortName.ts';
import { EFFECTS, type Effect } from '../brings.ts';
import { BAR, PLANNED, WEEK_STEPS, weekAt } from '../stageSound.ts';
import { useLoop } from '../useLoop.ts';
import { Brings } from './ui/Brings.tsx';
import { DayMark, type DayLook } from './ui/DayMark.tsx';
import { RecordCover } from './ui/RecordCover.tsx';

/** Below the days, every record has a line for its name and one for its pads. */
const padRow = (row: number) => row * 2 + 3;
const ORDER: DayLook[] = ['none', 'missed', 'possible', 'planned', 'open', 'done'];

/**
 * The week as a pattern: a row for every record, a column for every day. A day is one button and says all of it in
 * words. The row's name says what the record brings and how it stands. Every look draws it its own way: pads of a drum
 * machine, the acts of a line-up, the tracks of a mixtape (#359).
 */
export function WeekPads({
  days,
  selected,
  onPick,
  effects,
  helps,
  line,
  part,
  silent,
  onTake,
  onDrop,
}: {
  days: { iso: string; isToday: boolean; short: string; long: string; free: boolean; lines: DayLine[] }[];
  selected: string;
  onPick: (iso: string) => void;
  /** What the record brings. */
  effects: (line: DayLine) => Effect[];
  helps: (line: DayLine) => boolean;
  /** What a record is for, in one line; none without a goal. */
  line: (line: DayLine) => { text: string; goal: boolean } | undefined;
  /** The instrument it plays, the same as on the stage. */
  part: (line: DayLine) => Instrument;
  /** The plain mode has no sound. */
  silent: boolean;
  /** Takes or drops everything that is only suggested in this row. */
  onTake: (name: string) => void;
  onDrop: (name: string) => void;
}) {
  const { t } = useTranslation();
  const loop = useLoop();
  /** The day that is heard right now. */
  const [beat, setBeat] = useState<number>();
  const sounds = days.map((d) =>
    d.lines
      .filter((l) => l.look === 'done' || l.look === 'planned')
      .map((l) => ({ instrument: part(l), volume: l.look === 'done' ? 1 : PLANNED })),
  );
  const playing = loop.playing !== undefined;
  const more = t('week.padsMore');
  const lanes = lanesOf(days, more);
  const rows: Lane[] = lanes.length > 0 ? lanes : [{ name: t('week.padsNone'), lines: [] }];
  const waiting = lanes.filter((l) => l.name !== more && l.lines.some((x) => x.look === 'possible'));
  const lineOf = (lines: readonly DayLine[], lane: Lane): DayLine | undefined =>
    lines.filter((l) => lane.lines.includes(l)).sort((a, b) => ORDER.indexOf(b.look) - ORDER.indexOf(a.look))[0];
  const small = (lane: Lane) => lane.name !== more && lane.lines.length > 0 && lane.lines.every((l) => l.small);
  /** Where the sessions and the short ones begin, for the looks that part them. */
  const firstShort = rows.findIndex(small);
  const begins = (row: number) => (row === firstShort ? ' short-ones' : row === 0 ? ' sessions' : '');
  const stands = (lane: Lane) => {
    const count = (look: DayLook) => lane.lines.filter((l) => l.look === look).length;
    return [
      ...(count('done') > 0 ? [t('week.sum.done', { count: count('done') })] : []),
      ...(count('planned') > 0 ? [t('week.sum.planned', { count: count('planned') })] : []),
      ...(count('possible') > 0 ? [t('week.lane.waits', { count: count('possible') })] : []),
      ...(count('open') > 0 ? [t('week.open')] : []),
      ...(count('missed') === lane.lines.length && lane.lines.length > 0 ? [t('week.fellOut')] : []),
    ].join(' · ');
  };
  // Only what is on screen needs explaining.
  const looks = (['done', 'planned', 'possible', 'open', 'missed'] as const).filter((look) =>
    lanes.some((lane) => lane.lines.some((l) => l.look === look)),
  );
  return (
    <>
      <ol
        className="week-pads"
        aria-label={t('week.days')}
        style={{ gridTemplateRows: `auto repeat(${rows.length * 2}, auto)` }}
      >
        {days.map((d, col) => (
          <li
            key={d.iso}
            className={
              [d.isToday ? 'now' : '', playing && beat === col ? 'beat' : ''].filter(Boolean).join(' ') || undefined
            }
            style={{ gridColumn: col + 1 }}
          >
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
              {rows.map((lane, row) => {
                const line = lineOf(d.lines, lane);
                return (
                  <span key={row} className={small(lane) ? 'pad short' : 'pad'} style={{ gridRow: padRow(row) }}>
                    {line ? (
                      <DayMark look={line.look} />
                    ) : (
                      <span className={`day-mark ${d.free ? 'free' : 'off'}`} aria-hidden="true" />
                    )}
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
        {rows.map((lane, row) => {
          const first = lane.name === more ? undefined : lane.lines[0];
          const kinds = first ? kindsOf(lane).map(shortName) : [];
          const brings = EFFECTS.filter((e) => first && lane.lines.some((l) => effects(l).includes(e)));
          const routine = first && lane.lines.find((l) => l.routine)?.routine;
          return (
            <li key={lane.name} className={`pad-name${begins(row)}`} style={{ gridRow: padRow(row) - 1 }}>
              {first?.cover && <RecordCover record={first.cover} />}
              <span className="lane-name">{shortName(lane.name)}</span>
              <span className="lane-stands">{stands(lane)}</span>
              {kinds.length > 0 && (
                <span className="lane-kinds">
                  {kinds.map((k) => (
                    <span key={k}>{k}</span>
                  ))}
                </span>
              )}
              {routine && <span className="lane-routine">{t('routine.of', { name: routine })}</span>}
              {first && <Brings effects={brings} goal={lane.lines.some(helps)} line={line(first)} />}
            </li>
          );
        })}
      </ol>
      {!silent && sounds.some((d) => d.length > 0) && (
        <div className="week-play">
          <button
            type="button"
            className="stage-listen"
            onClick={() =>
              playing
                ? loop.stop()
                : loop.start(
                    'week',
                    WEEK_STEPS,
                    (step) => weekAt(sounds, step),
                    (step) => setBeat(Math.floor(step / BAR)),
                  )
            }
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d={playing ? 'M4 3h4v12H4zM10 3h4v12h-4z' : 'M4 2l11 7-11 7z'} fill="currentColor" />
            </svg>
            {t(playing ? 'stage.stop' : 'week.play')}
          </button>
          <p className="small">{t('week.playHow')}</p>
        </div>
      )}
      {/* Suggested records wait for a yes, below the squares: over them they would cover a day's button. */}
      {waiting.length > 0 && (
        <ul className="lane-waits" aria-label={t('week.lane.waiting')}>
          {waiting.map(({ name, lines }) => (
            <li key={name}>
              {lines[0]!.cover && <RecordCover record={lines[0]!.cover} />}
              <strong>{shortName(name)}</strong>
              <span className="lane-actions">
                <button type="button" aria-label={t('week.lane.takeLabel', { name })} onClick={() => onTake(name)}>
                  {t('week.lane.take')}
                </button>
                <button
                  type="button"
                  className="ghost"
                  aria-label={t('week.lane.dropLabel', { name })}
                  onClick={() => onDrop(name)}
                >
                  {t('week.lane.drop')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {lanes.length > 0 && (
        <ul className="pads-key small" aria-hidden="true">
          {looks.map((look) => (
            <li key={look}>
              <DayMark look={look} /> {t(`week.key.${look}`)}
            </li>
          ))}
          {days.some((d) => d.free) && (
            <li>
              <span className="day-mark free" /> {t('week.key.free')}
            </li>
          )}
        </ul>
      )}
    </>
  );
}
