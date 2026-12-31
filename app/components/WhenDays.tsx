import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isPaused, type IsoDate, type Lang, type Profile } from '../../core/index.ts';
import { localeOf } from '../format.ts';

/**
 * Which days (#288, #342): the calendar suggests them, and who wants others opens the next seven days to tap. What is
 * there already stays, and nothing is saved here.
 */
export function WhenDays({
  profile,
  days,
  has = [],
  on,
  onChange,
  text,
  suggested = false,
  choose = false,
  children,
}: {
  profile: Profile;
  days: readonly IsoDate[];
  /** Days that have it already. */
  has?: readonly IsoDate[];
  on: readonly IsoDate[];
  onChange: (on: IsoDate[]) => void;
  text: string;
  /** The picked days are the app's idea so far. */
  suggested?: boolean;
  /** Choosing days is what the person came for: they are open right away. */
  choose?: boolean;
  /** What the picked days mean. */
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short' });
  const long = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const names = new Intl.ListFormat(localeOf(lang)).format(on.map((d) => long.format(new Date(`${d}T12:00`))));
  return (
    <div className="when" role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <h5 id={`${id}-title`}>{t('when.title')}</h5>
      <p id={`${id}-text`}>{text}</p>
      {on.length > 0 && <p className="when-says">{t(suggested ? 'when.calendar' : 'when.yours', { days: names })}</p>}
      {children}
      <details open={choose || undefined}>
        <summary>{t(on.length > 0 ? 'when.others' : 'when.choose')}</summary>
        <div className="when-days">
          {days.map((d) => {
            const there = has.includes(d);
            const date = new Date(`${d}T12:00`);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={there || on.includes(d)}
                disabled={there || isPaused(profile, d)}
                onClick={() => onChange(on.includes(d) ? on.filter((x) => x !== d) : [...on, d].sort())}
              >
                <span>{short.format(date)}</span> <span>{date.getDate()}</span>
                <span className="when-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </details>
    </div>
  );
}
