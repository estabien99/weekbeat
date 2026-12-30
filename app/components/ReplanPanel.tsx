import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { LAST_RESORT_MIN, type Lang, type ReplanOffer } from '../../core/index.ts';
import { endTime, localeOf } from '../format.ts';
import { sessionName } from '../sessionName.ts';
import { reasonText } from '../reasonText.ts';

/**
 * The replan offers for a missed or moved session (week view and Heute): a new slot, a short fallback or letting it
 * go. The best offer comes first and is highlighted; focus moves to the heading when it opens.
 */
export function ReplanPanel({
  offers,
  others,
  now,
  onChoose,
  onCancel,
}: {
  offers: ReplanOffer[];
  /** The days outside the usual times (#286), folded away while there are other new slots. */
  others: ReplanOffer[];
  /** The session right now instead of on its later day. */
  now?: ReplanOffer;
  onChoose: (o: ReplanOffer) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  // Days of two weeks need their date.
  const dates = others.flatMap((o) => (o.kind === 'skip' ? [] : [o.session.start.slice(0, 10)]));
  const span = dates.length > 0 ? Date.parse(dates.at(-1)!) - Date.parse(dates[0]!) : 0;
  const otherFmt =
    span >= 7 * 86_400_000
      ? new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'short' })
      : dayFmt;
  const describe = (o: ReplanOffer, fmt?: Intl.DateTimeFormat): { title: string; detail?: string } => {
    if (o.kind === 'skip') return { title: o.text[lang] };
    const when = {
      day: (fmt ?? dayFmt).format(new Date(`${o.session.start.slice(0, 10)}T12:00`)),
      count: o.session.durationMin,
      from: o.session.start.slice(11, 16),
      to: endTime(o.session.start, o.session.durationMin),
      activity: sessionName(o.session, lang),
    };
    return {
      title: t(
        o.kind === 'new-slot'
          ? fmt
            ? 'plan.slot'
            : 'plan.newSlot'
          : o.session.durationMin === LAST_RESORT_MIN
            ? 'plan.tenMinutes'
            : 'plan.fallbackTitle',
        when,
      ),
      // The title of a short one says it all already.
      detail: o.kind === 'new-slot' ? reasonText(o.session.why, lang) : undefined,
    };
  };
  // Without room in the usual times the other days are the best offer, before a shorter session or none.
  const newSlot = offers.some((o) => o.kind === 'new-slot');
  const otherList = others.length > 0 && (
    <details open={!newSlot}>
      <summary>{t('plan.otherDay')}</summary>
      <ul className="offers">
        {others.map((o) => (
          <li key={o.kind === 'skip' ? 'skip' : o.session.id}>
            <button type="button" className="ghost" onClick={() => onChoose(o)}>
              <span className="offer-title">{describe(o, otherFmt).title}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
  return (
    <div className="subcard replan" role="group" aria-labelledby="replan-title">
      <h4 id="replan-title" ref={heading} tabIndex={-1}>
        {t('plan.replanTitle')}
      </h4>
      {now && now.kind !== 'skip' && (
        <ul className="offers">
          <li>
            <button type="button" className="ghost" onClick={() => onChoose(now)}>
              <span className="offer-title">
                {t('plan.rightNow', {
                  from: now.session.start.slice(11, 16),
                  to: endTime(now.session.start, now.session.durationMin),
                })}
              </span>
            </button>
          </li>
        </ul>
      )}
      {!newSlot && otherList}
      <ul className="offers">
        {offers.map((o, i) => {
          const { title, detail } = describe(o);
          return (
            <li key={o.kind === 'skip' ? 'skip' : o.session.id}>
              <button
                type="button"
                className={i === 0 && (newSlot || others.length === 0) ? undefined : 'ghost'}
                onClick={() => onChoose(o)}
              >
                <span className="offer-title">{title}</span>
                {detail && <span className="offer-detail">{detail}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {newSlot && otherList}
      <button type="button" className="ghost" onClick={onCancel}>
        {t('common.cancel')}
      </button>
    </div>
  );
}
