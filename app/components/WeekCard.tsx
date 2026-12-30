import { useTranslation } from 'react-i18next';
import { isoWeekday, toIsoDate, type MergedSession, type PlannedSession, type TimeWindow } from '../../core/index.ts';
import { DayMark, type DayLook } from './ui/DayMark.tsx';
import { weekdayNames } from '../format.ts';
import { OTHER_HASH } from '../sunday.ts';

/**
 * The one number on Heute (#220): how many of this week's planned sessions are done, over seven days that are done,
 * planned or still possible. What was done on top is named, never counted into "2 von 3".
 */
export function WeekCard({
  days,
  today,
  planned,
  done,
  windows,
  restDays,
  goal,
  different,
}: {
  days: Date[];
  today: string;
  /** Accepted and done sessions of the week. */
  planned: readonly PlannedSession[];
  /** What happened, merged. */
  done: readonly MergedSession[];
  /** The person's times this week. */
  windows: readonly TimeWindow[];
  restDays: readonly string[];
  /** Sessions the weekly goal asks for, when it counts sessions. */
  goal?: number;
  /** Offers "This week is different" (#230); not while the plan rests. */
  different: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage;
  const [long, short] = [weekdayNames(lang), weekdayNames(lang, 'short')];
  const ids = new Set(planned.map((s) => s.id));
  const extra = done.filter((m) => !m.logs.some((l) => l.plannedSessionId && ids.has(l.plannedSessionId)));
  const ticked = planned.filter((s) => s.status === 'done').length;
  const stateOf = (d: Date): DayLook => {
    const iso = toIsoDate(d);
    const here = planned.filter((s) => s.start.startsWith(iso));
    if (here.some((s) => s.status !== 'done' && iso >= today)) return 'planned';
    if (here.some((s) => s.status === 'done') || extra.some((m) => m.primary.start.startsWith(iso))) return 'done';
    const free = windows.some((w) => w.day === isoWeekday(d));
    return iso >= today && free && !restDays.includes(iso) ? 'possible' : 'none';
  };
  return (
    <section className="card week-card" aria-labelledby="week-card">
      <h3 id="week-card">
        {planned.length > 0
          ? t('today.weekDone', { done: ticked, count: planned.length })
          : t('today.weekFree', { count: extra.length })}
      </h3>
      {planned.length > 0 && extra.length > 0 && (
        <p className="muted">{t('today.weekExtra', { count: extra.length })}</p>
      )}
      {goal !== undefined && planned.length > 0 && goal !== planned.length && (
        <p className="muted">{t('today.weekGoal', { count: planned.length, goal })}</p>
      )}
      <ol className="week-dots" aria-label={t('week.days')}>
        {days.map((d, i) => {
          const state = stateOf(d);
          return (
            <li key={i} className={toIsoDate(d) === today ? 'now' : undefined}>
              <span aria-hidden="true">{short[i]}</span>
              <DayMark look={state} />
              <span className="sr-only">
                {long[i]}: {t(`today.dayState.${state}`)}
              </span>
            </li>
          );
        })}
      </ol>
      {different && (
        <a className="small" href={OTHER_HASH}>
          {t('other.title')}
        </a>
      )}
    </section>
  );
}
