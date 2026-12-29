import { useId, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, Profile, WeekLook, WeekSession, WeekUnit } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { kmText } from '../distance.ts';
import { localeOf } from '../format.ts';
import { sessionName } from '../sessionName.ts';
import { Check } from './ui/Check.tsx';

/**
 * The weeks as bars, one row each, the running one first; a tap opens what was done (#230). Rows instead of columns,
 * so each is large enough to tap and has its number beside it, also at 320 px.
 */
export function WeekRows({
  weeks,
  unit,
  people,
}: {
  weeks: readonly WeekLook[];
  unit: WeekUnit;
  people: readonly Profile[];
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [open, setOpen] = useState<string>();
  const most = Math.max(...weeks.map((w) => w.amounts[unit]));
  const span = new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'short' });
  const dates = (monday: string) => {
    const from = new Date(`${monday}T12:00`);
    return span.formatRange(from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6));
  };
  return (
    <ul className="history-rows">
      {weeks.map((w) => {
        const amount = w.amounts[unit];
        const shown = open === w.weekStart;
        return (
          <li key={w.weekStart}>
            <button
              type="button"
              className="history-row"
              aria-expanded={shown}
              aria-controls={shown ? `${id}${w.weekStart}` : undefined}
              onClick={() => setOpen(shown ? undefined : w.weekStart)}
            >
              <span className="history-when">
                {w.running ? t('weeks.running') : dates(w.weekStart)}
                {w.status === 'paused' && <span className="muted small"> {t('weeks.paused')}</span>}
              </span>
              <span className="history-bar" aria-hidden="true">
                {amount > 0 && <span style={{ '--share': amount / most } as CSSProperties} />}
              </span>
              <span className="history-amount">
                {w.status === 'met' && (
                  <>
                    <Check />
                    <span className="sr-only">{t('weeks.met')}, </span>
                  </>
                )}
                {kmText(amount, lang)}
                <span className="sr-only"> {t(`weeks.units.${unit}`)}</span>
              </span>
            </button>
            {shown && (
              <div id={`${id}${w.weekStart}`} className="history-open">
                <WeekDone week={w} people={people} lang={lang} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function WeekDone({ week, people, lang }: { week: WeekLook; people: readonly Profile[]; lang: Lang }) {
  const { t } = useTranslation();
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: 'numeric', month: 'short' });
  const { sessions, minutes, km } = week.amounts;
  const nothing = sessions === 0 && week.microMinutes === 0;

  const goal = () => {
    const [first, ...others] = week.goals;
    if (!first || nothing || week.status === 'paused') return undefined;
    if (week.status === 'met') return t('weeks.goalMet');
    const so =
      others.length > 0
        ? t('weeks.goals', { done: week.goals.filter((g) => g.reached).length, target: week.goals.length })
        : t(`weeks.${first.goal.kind}`, {
            done: kmText(Math.min(first.done, first.goal.target), lang),
            target: first.goal.target,
          });
    return t('weeks.goalSo', { so });
  };
  const line = (s: WeekSession) => {
    const { primary } = s.session;
    const name = s.planned
      ? sessionName(s.planned, lang)
      : (activityCatalogue.find((a) => a.id === primary.activityTypeId)?.name[lang] ?? primary.activityTypeId);
    const meet = s.planned?.meet;
    const names = [
      ...(meet?.with && !meet.asked ? [meet.with] : []),
      ...(s.planned?.withProfileIds ?? []).flatMap((id) => people.find((p) => p.id === id)?.name ?? []),
    ];
    return [
      name,
      t('weeks.min', { count: s.minutes }),
      ...(s.km ? [`${kmText(s.km, lang)} km`] : []),
      ...(names.length > 0
        ? [t('weeks.with', { names: new Intl.ListFormat(localeOf(lang), { type: 'conjunction' }).format(names) })]
        : []),
    ].join(', ');
  };
  const reached = goal();
  return (
    <>
      <p>
        {nothing
          ? week.status === 'paused'
            ? t('weeks.pausedLong')
            : week.running
              ? t('weeks.fresh')
              : t('weeks.quiet')
          : [
              t('weeks.sum.sessions', { count: sessions }),
              t('weeks.sum.minutes', { count: minutes }),
              ...(km > 0 ? [`${kmText(km, lang)} km`] : []),
            ].join(' · ')}
      </p>
      {reached && <p className={week.status === 'met' ? 'ok' : 'muted'}>{reached}</p>}
      {week.done.length > 0 && (
        <ul>
          {week.done.map((s) => (
            <li key={s.session.primary.id}>
              <span className="muted">{day.format(new Date(s.session.primary.start))}</span> {line(s)}
            </li>
          ))}
        </ul>
      )}
      {week.microMinutes > 0 && <p className="muted">{t('weeks.micro', { count: week.microMinutes })}</p>}
    </>
  );
}
