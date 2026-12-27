import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { completeSession, type Lang } from '../../core/index.ts';
import { GARMIN_SOURCE, garminAttribution } from '../../connectors/intervals-icu/intervalsIcu.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import type { RecordedQuestion } from '../recordedQuestion.ts';
import { sessionName } from '../sessionName.ts';

/** One question when a recording may be the planned session (#230); leaving it unanswered costs nothing. */
export function RecordedCard({
  question: { session, recording },
  onYes,
  onNo,
}: {
  question: RecordedQuestion;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [busy, setBusy] = useState(false);
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(
    new Date(`${session.start.slice(0, 10)}T12:00`),
  );
  const yes = async () => {
    setBusy(true);
    try {
      await completeSession(db, session.id, {
        start: recording.start.slice(0, 16),
        durationMin: recording.durationMin,
      });
      onYes();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby="recorded-question">
      <h3 id="recorded-question">{t('recorded.title')}</h3>
      <p>
        {t('recorded.text', {
          device: recording.source === GARMIN_SOURCE ? garminAttribution(recording.device) : recording.source,
          activity: sessionName(recording, lang),
          time: recording.start.slice(11, 16),
          count: recording.durationMin,
        })}
      </p>
      <p className="muted">{t('recorded.planned', { activity: sessionName(session, lang), day })}</p>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void yes()}>
          {t('recorded.yes')}
        </button>
        <button type="button" className="ghost" onClick={onNo}>
          {t('recorded.no')}
        </button>
      </div>
    </section>
  );
}
