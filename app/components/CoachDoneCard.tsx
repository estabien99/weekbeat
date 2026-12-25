import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { completeSession, type Lang } from '../../core/index.ts';
import { garminAttribution, GARMIN_SOURCE } from '../../connectors/intervals-icu/intervalsIcu.ts';
import type { CoachQuestion } from '../coachDone.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { meHash } from '../mePages.ts';
import { sessionName } from '../sessionName.ts';

const STEP = 5;

/**
 * The one question after a Freeletics day (#198): done, and how long? Filled in with the usual length, or with what
 * a watch recorded that day, so one tap is enough. Leaving it unanswered costs nothing.
 */
export function CoachDoneCard({
  question,
  garminConnected,
  onDone,
  onNot,
  children,
}: {
  question: CoachQuestion;
  garminConnected: boolean;
  onDone: () => void;
  onNot: () => void;
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [chosen, setChosen] = useState<number>();
  const [notThat, setNotThat] = useState(false);
  const [busy, setBusy] = useState(false);
  const { session } = question;
  const recording = notThat ? undefined : question.recording;
  const minutes = recording?.durationMin ?? chosen ?? question.minutes;
  const when = t('coachDone.when', {
    day: new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(
      new Date(`${session.start.slice(0, 10)}T12:00`),
    ),
    time: session.start.slice(11, 16),
  });
  const save = async () => {
    setBusy(true);
    try {
      await completeSession(db, session.id, {
        durationMin: minutes,
        ...(recording ? { start: recording.start.slice(0, 16) } : {}),
      });
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card coach-done" aria-labelledby="coach-done">
      <h3 id="coach-done">{t('coachDone.title')}</h3>
      <p className="muted">
        {sessionName(session, lang)} · {when}
      </p>
      {recording ? (
        <p>
          {t('coachDone.recorded', {
            device: recording.source === GARMIN_SOURCE ? garminAttribution(recording.device) : recording.source,
            time: recording.start.slice(11, 16),
            count: minutes,
          })}
        </p>
      ) : (
        <div className="minutes-step" role="group" aria-label={t('coachDone.length')}>
          <button
            type="button"
            className="ghost"
            aria-label={t('coachDone.less')}
            disabled={minutes <= STEP}
            onClick={() => setChosen(Math.max(STEP, minutes - STEP))}
          >
            −
          </button>
          <output>{t('today.minutes', { count: minutes })}</output>
          <button
            type="button"
            className="ghost"
            aria-label={t('coachDone.more')}
            onClick={() => setChosen(minutes + STEP)}
          >
            +
          </button>
        </div>
      )}
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void save()}>
          {t(recording ? 'coachDone.yes' : 'coachDone.done')}
        </button>
        {recording && (
          <button type="button" className="ghost" onClick={() => setNotThat(true)}>
            {t('coachDone.other')}
          </button>
        )}
        <button type="button" className="ghost" onClick={onNot}>
          {t('coachDone.not')}
        </button>
      </div>
      {garminConnected && !question.recording && (
        <p className="muted small">
          {t('coachDone.sync')} <a href={meHash('connect')}>{t('coachDone.syncLink')}</a>
        </p>
      )}
      {children}
    </section>
  );
}
