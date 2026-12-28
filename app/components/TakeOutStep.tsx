import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isoWeekday, type Lang, type PlannedSession } from '../../core/index.ts';
import { weekdayNames } from '../format.ts';
import { takeOut } from '../otherWeek.ts';
import { timeText } from '../plannedTime.ts';
import { sessionName } from '../sessionName.ts';

/** Focus follows the step, so a screen reader starts at its top. */
export function StepHeading({ id, text }: { id: string; text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h3 id={id} ref={ref} tabIndex={-1}>
      {text}
    </h3>
  );
}

/** Sessions that no longer go with the week (#230): the person ticks what falls out, nothing goes silently. */
export function TakeOutStep({
  id,
  planned,
  suggested,
  booked = [],
  onDone,
}: {
  id: string;
  planned: readonly PlannedSession[];
  /** Ticked at first. */
  suggested: readonly string[];
  /** Booked ones that no longer fit; they stay. */
  booked?: readonly PlannedSession[];
  onDone: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  const [out, setOut] = useState(suggested);
  const label = (s: PlannedSession) =>
    `${short[isoWeekday(new Date(`${s.start.slice(0, 10)}T12:00`)) - 1]}, ${timeText(s, t)}: ${sessionName(s, lang)}`;
  return (
    <section className="card other-week" aria-labelledby={id}>
      <StepHeading id={id} text={t('other.outTitle')} />
      {planned.length > 0 && (
        <>
          <p>{t('other.outHint')}</p>
          <fieldset className="choices">
            <legend className="sr-only">{t('other.outTitle')}</legend>
            {planned.map((s) => (
              <label key={s.id} className="choice">
                <input
                  type="checkbox"
                  checked={out.includes(s.id)}
                  onChange={(e) => setOut(e.target.checked ? [...out, s.id] : out.filter((o) => o !== s.id))}
                />
                <span>{label(s)}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}
      {booked.length > 0 && <p>{t('other.booked', { list: booked.map(label).join(' · ') })}</p>}
      <div className="actions">
        <button
          type="button"
          onClick={() =>
            void takeOut(out).then(() =>
              onDone(out.length > 0 ? t('other.takenOut', { count: out.length }) : t('other.saved')),
            )
          }
        >
          {out.length > 0 ? t('other.takeOut', { count: out.length }) : t('other.keepAll')}
        </button>
      </div>
    </section>
  );
}
