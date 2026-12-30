import { useTranslation } from 'react-i18next';
import type { IsoDate, Lang, TrackNote } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { dayHash } from '../askHash.ts';
import { weekdayNames } from '../format.ts';
import { sessionName } from '../sessionName.ts';
import { stripDays } from '../weekSum.ts';
import { Check } from './ui/Check.tsx';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

/** Sessions of a day drawn side by side; more are named, not drawn. */
const DAY_ICONS = 2;

/** The week in seven days (#288), the same on "Heute" and "Entdecken": what plays when. A day opens in "Woche". */
export function WeekStrip({
  weekStart,
  today,
  notes,
  plain,
  isLit = () => false,
}: {
  weekStart: IsoDate;
  today: IsoDate;
  notes: readonly TrackNote[];
  plain: boolean;
  isLit?: (day: number, notes: readonly TrackNote[]) => boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [long, short] = [weekdayNames(lang), weekdayNames(lang, 'short')];
  return (
    <ol className="week-strip">
      {stripDays(weekStart).map((iso, day) => {
        const own = notes.filter((n) => n.day === day);
        const sessions = own.filter((n) => n.kind === 'session');
        const brief = own.filter((n) => n.kind !== 'session');
        const says = [
          ...sessions.map((n) => {
            const what = n.planned
              ? sessionName(n.planned, lang)
              : (activityCatalogue.find((a) => a.id === n.activityTypeId)?.name[lang] ?? t('mixer.any'));
            return n.done ? t('stage.dayDone', { name: what }) : what;
          }),
          ...(brief.length > 0 ? [t('stage.daySnack')] : []),
        ];
        const done = sessions.length > 0 && sessions.every((n) => n.done);
        const look = [
          sessions.length > 0 ? (done ? 'done' : 'plan') : '',
          iso === today ? 'now' : '',
          isLit(day, own) ? 'lit' : '',
        ];
        return (
          <li key={iso} data-day={day} className={look.filter(Boolean).join(' ')}>
            <a href={dayHash(iso)} aria-current={iso === today ? 'date' : undefined}>
              <span aria-hidden="true">{short[day]}</span>
              <span className="stage-day" aria-hidden="true">
                {[...new Set(sessions.map((n) => n.instrument))].slice(0, DAY_ICONS).map((p) => (
                  <InstrumentIcon key={p} place={p} plain={plain} />
                ))}
                {done && <Check />}
                {brief.length > 0 && <span className="stage-snack" />}
              </span>
              <span className="sr-only">
                {long[day]}: {says.join(', ') || t('stage.dayFree')}
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
