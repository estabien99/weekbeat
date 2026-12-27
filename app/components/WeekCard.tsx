import { useTranslation } from 'react-i18next';
import { isoWeekday, toIsoDate, type Availability, type MergedSession, type PlannedSession } from '../../core/index.ts';
import { weekdayNames } from '../format.ts';

type DayState = 'done' | 'planned' | 'possible' | 'none';

/**
 * The one number on Heute (#220): how many of this week's planned sessions are done, over seven days that are done,
 * planned or still possible. What was done on top is named, never counted into "2 von 3".
 */
export function WeekCard({
  days,
  today,
  planned,
  done,
  availability,
  restDays,
}: {
  days: Date[];
  today: string;
  /** Accepted and done sessions of the week. */
  planned: readonly PlannedSession[];
  /** What happened, merged. */
  done: readonly MergedSession[];
  availability?: Availability;
  restDays: readonly string[];
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage;
  const [long, short] = [weekdayNames(lang), weekdayNames(lang, 'short')];
  const ids = new Set(planned.map((s) => s.id));
  const extra = done.filter((m) => !m.logs.some((l) => l.plannedSessionId && ids.has(l.plannedSessionId)));
  const ticked = planned.filter((s) => s.status === 'done').length;
  const stateOf = (d: Date): DayState => {
    const iso = toIsoDate(d);
    const here = planned.filter((s) => s.start.startsWith(iso));
    if (here.some((s) => s.status !== 'done' && iso >= today)) return 'planned';
    if (here.some((s) => s.status === 'done') || extra.some((m) => m.primary.start.startsWith(iso))) return 'done';
    const free = availability?.windows.some((w) => w.day === isoWeekday(d));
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
      <ol className="week-dots" aria-label={t('week.days')}>
        {days.map((d, i) => {
          const state = stateOf(d);
          return (
            <li key={i} className={toIsoDate(d) === today ? 'now' : undefined}>
              <span aria-hidden="true">{short[i]}</span>
              <span className={`day-mark ${state}`} aria-hidden="true">
                {state === 'done' && (
                  <svg width="16" height="16" viewBox="0 0 18 18">
                    <path
                      d="M3.5 9.5l3.5 3.5 7.5-8"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </span>
              <span className="sr-only">
                {long[i]}: {t(`today.dayState.${state}`)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
