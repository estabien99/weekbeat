import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang } from '../../core/index.ts';
import { GARMIN_SOURCE, garminAttribution } from '../../connectors/intervals-icu/intervalsIcu.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { spanOf, takeRecording, type RecordedQuestion } from '../recordedQuestion.ts';
import { sessionName } from '../sessionName.ts';

/** One question when a recording or an own entry may be the planned session (#230, #288); leaving it unanswered costs nothing. */
export function RecordedCard({
  question: { session, recording, parts, ticked },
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
  const device = recording.source === GARMIN_SOURCE ? garminAttribution(recording.device) : recording.source;
  const activity = sessionName(recording, lang);
  const span = spanOf(parts);
  const yes = async () => {
    setBusy(true);
    try {
      await takeRecording(db, { session, parts, ...(ticked ? { ticked } : {}) });
      onYes();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby="recorded-question">
      <h3 id="recorded-question">{t('recorded.title')}</h3>
      <p>
        {parts.length > 1
          ? t('recorded.parts', { device, activity, parts: parts.length, from: span.start.slice(11), to: span.end })
          : t(recording.source === 'manual' ? 'recorded.own' : 'recorded.text', {
              device,
              activity,
              time: recording.start.slice(11, 16),
              count: recording.durationMin,
            })}
      </p>
      <p className="muted">
        {t(ticked ? 'recorded.ticked' : 'recorded.planned', {
          activity: sessionName(session, lang),
          day,
          time: session.start.slice(11, 16),
        })}
      </p>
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
