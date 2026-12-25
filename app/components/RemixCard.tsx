import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { remixSpan, toIsoDate, undoRemix, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { REMIX_HASH } from '../patternText.ts';
import { useRemix } from '../remixData.ts';
import { useDateText } from '../useDateText.ts';

/** The question where the sound should go (#138) when it is due, or what was chosen and the way back. */
export function RemixCard({ profile, now }: { profile: Profile; now: Date }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [undone, setUndone] = useState(false);
  const state = useRemix(profile, now);
  if (!state) return null;
  const { current, due } = state;
  if (!current && !due && !undone) return null;
  const span = current && remixSpan(current);
  return (
    <section className="card" aria-labelledby="remix-card">
      <h3 id="remix-card">{t('remix.title')}</h3>
      {current && span && (
        <>
          <p>
            <strong>{t(`remix.${current.direction}.name`)}</strong>
            {current.activityTypeId &&
              `: ${activityCatalogue.find((a) => a.id === current.activityTypeId)?.name[lang] ?? current.activityTypeId}`}
          </p>
          <p className="muted">
            {t(span.from > toIsoDate(now) ? 'remix.from' : 'remix.until', {
              from: dateText(span.from),
              to: dateText(span.to),
            })}
          </p>
          <div className="actions">
            <button
              type="button"
              className="ghost"
              onClick={() => void undoRemix(db, profile.id).then(() => setUndone(true))}
            >
              {t('remix.undo')}
            </button>
          </div>
        </>
      )}
      <p role="status" className="ok">
        {undone && !current ? t('remix.undone') : ''}
      </p>
      {due && (
        <>
          <p className="muted">{t('remix.cardText')}</p>
          <div className="actions">
            <a className="btn" href={REMIX_HASH}>
              {t('remix.open')}
            </a>
          </div>
        </>
      )}
    </section>
  );
}
