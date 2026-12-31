import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { WeekEntry } from '../aimWeek.ts';
import { barState, gapOf, type WeekBar } from '../brings.ts';
import { weekdayNames } from '../format.ts';
import { sessionName } from '../sessionName.ts';
import { shortName } from '../shortName.ts';

/** Blocks of a bar; more than that only shows in the number. */
const MOST = 5;

const activityName = (id: string, lang: Lang) => shortName(activityCatalogue.find((a) => a.id === id)!.name[lang]);

/**
 * What this week brings, one bar each (#339): solid is done, outlined is planned, and a line marks what the goal in
 * front asks for. A tap says which sessions bring it. What is missing is named once and never late.
 */
export function AimBars({
  bars,
  homeless,
  calm,
  onOpen,
}: {
  bars: readonly WeekBar[];
  /** The sport the goal is about has no place yet, so it can't be planned. */
  homeless: boolean;
  /** Nothing to add any more: a week that is over, or a pause. */
  calm: boolean;
  /** The bar that is open now. */
  onOpen?: ((id: string | undefined) => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  const [open, setOpen] = useState<string>();
  if (bars.length === 0) return null;
  const gap = calm ? undefined : gapOf(bars);
  const asked = bars.some((b) => b.target !== undefined);
  const nameOf = (b: WeekBar) => (b.id === 'sport' ? activityName(b.activityTypeId!, lang) : t(`aim.part.${b.id}`));
  const rows = Math.min(MOST, Math.max(2, ...bars.map((b) => Math.max(b.done + b.planned, b.target ?? 0))));
  /** One entry per sport: how often it is done and the days that are ahead. */
  const names = (list: readonly WeekEntry[]) => {
    const name = (e: WeekEntry) =>
      e.session ? shortName(sessionName(e.session, lang)) : activityName(e.activityTypeId, lang);
    return [...new Set(list.map(name))].map((n) => {
      const es = list.filter((e) => name(e) === n);
      const done = es.filter((e) => e.done).length;
      const days = es.filter((e) => !e.done).map((e) => short[(new Date(`${e.on}T12:00`).getDay() + 6) % 7]!);
      return `${n} (${[...(done > 0 ? [t('aim.part.did', { count: done })] : []), ...days].join(', ')})`;
    });
  };
  const says = (b: WeekBar) => {
    const state = barState(b, gap);
    return t(`aim.bar.${state === 'extra' && !asked ? 'there' : state}`);
  };
  const shown = bars.find((b) => b.id === open);
  const detail = shown && [
    ...(shown.by.length > 0 ? [`${names(shown.by).join(', ')}.`] : []),
    ...(shown.id === 'skill' ? [t('aim.bar.skill', { count: shown.done + shown.planned })] : []),
    t(
      shown.target === undefined
        ? asked && shown.id !== 'skill'
          ? 'aim.bar.isExtra'
          : 'aim.bar.free'
        : shown.full
          ? 'aim.bar.isFull'
          : 'aim.bar.asks',
      { count: shown.target ?? 0 },
    ),
  ];
  return (
    <>
      <ul className="aim-bars" aria-label={t('aim.week')}>
        {bars.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              className={`aim-bar effect-${b.id} ${barState(b, gap)}`}
              aria-expanded={open === b.id}
              onClick={() => {
                const now = open === b.id ? undefined : b.id;
                setOpen(now);
                onOpen?.(now);
              }}
            >
              <span className="aim-blocks" aria-hidden="true" style={{ '--rows': rows } as CSSProperties}>
                {Array.from({ length: rows }, (_, n) => rows - 1 - n).map((i) => (
                  <span
                    key={i}
                    className={[
                      i < b.done ? 'done' : i < b.done + b.planned ? 'planned' : '',
                      i + 1 === b.target ? 'need' : '',
                    ].join(' ')}
                  />
                ))}
              </span>
              <strong>{nameOf(b)}</strong>
              <span className="aim-says">{says(b)}</span>
              <span className="sr-only">
                {t('aim.bar.count', { done: b.done, planned: b.planned })}
                {b.target !== undefined && ` ${t('aim.bar.asks', { count: b.target })}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {detail && <p className="aim-detail">{detail.join(' ')}</p>}
      {homeless && (
        <p>
          <a href="#/orte">{t('aim.part.place')}</a>
        </p>
      )}
    </>
  );
}
