import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, WayWeek } from '../../core/index.ts';
import { kmText } from '../distance.ts';
import { useDateText } from '../useDateText.ts';

/** The weeks to a big goal as a row of bars; the list below says the same in words. */
export function WayBars({ way }: { way: readonly WayWeek[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const most = Math.max(...way.map((w) => w.km));
  return (
    <>
      <div className="way" aria-hidden="true">
        {way.map((w) => (
          <span key={w.week} className={`way-${w.kind}`} style={{ '--share': w.km / most } as CSSProperties} />
        ))}
      </div>
      <details>
        <summary>{t('bigGoal.weeks')}</summary>
        <ol className="way-list">
          {way.map((w) => (
            <li key={w.week}>
              <span className="muted">{t('bigGoal.weekFrom', { date: date(w.week) })}</span>
              <span>{t(w.kind === 'day' ? 'bigGoal.weekDay' : 'bigGoal.weekKm', { km: kmText(w.km, lang) })}</span>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
