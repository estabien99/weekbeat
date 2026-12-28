import { useTranslation } from 'react-i18next';
import type { GameWeek, Lang, WeekHistory } from '../../core/index.ts';
import { kmText } from '../distance.ts';
import { localeOf } from '../format.ts';

const SHOWN = 4;

/** How the last weeks went, "5 von 7" (#230): what was done, never what was not. */
export function PastWeeks({ weeks }: { weeks: WeekHistory['weeks'] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const past = weeks.slice(0, -1).slice(-SHOWN).reverse();
  if (past.length === 0) return null;
  const dateFmt = new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'short' });
  const span = (monday: string) => {
    const from = new Date(`${monday}T12:00`);
    return dateFmt.formatRange(from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6));
  };
  const amount = (w: GameWeek) => {
    if (w.status === 'paused') return t('weeks.paused');
    if (w.share === 0) return t('weeks.quiet');
    const [first, ...others] = w.goals;
    if (others.length > 0)
      return t('weeks.goals', { done: w.goals.filter((g) => g.reached).length, target: w.goals.length });
    const { goal, done } = first!;
    return t(`weeks.${goal.kind}`, { done: kmText(Math.min(done, goal.target), lang), target: goal.target });
  };
  return (
    <>
      <h4>{t('weeks.title')}</h4>
      <ul className="quests past-weeks">
        {past.map((w) => (
          <li key={w.weekStart}>
            <span className="past-week">
              <span id={`week-${w.weekStart}`}>{span(w.weekStart)}</span>
              <span className={w.status === 'met' ? 'ok' : 'muted'}>
                {amount(w)}
                {w.status === 'met' && ` · ${t('weeks.met')}`}
              </span>
            </span>
            {w.share > 0 && (
              <span className="quest-progress">
                <progress aria-labelledby={`week-${w.weekStart}`} value={w.share} max={1} />
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="muted small">{t('weeks.hint')}</p>
    </>
  );
}
