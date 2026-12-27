import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, Lang, PlannedSession, Profile, UnsortedRecording } from '../../core/index.ts';
import { GARMIN_SOURCE, garminAttribution } from '../../connectors/intervals-icu/intervalsIcu.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { localeOf } from '../format.ts';
import { sortRecording } from '../garmin.ts';
import { ActivityOptions } from './ActivityOptions.tsx';

/** What was planned around the recording's start: the best first guess, but only the person decides. */
function plannedThen(sessions: readonly PlannedSession[], r: UnsortedRecording): Id | undefined {
  const at = (iso: string) => new Date(iso).getTime();
  return sessions.find(
    (s) =>
      s.status === 'accepted' &&
      at(s.start) < at(r.start) + r.durationMin * 60_000 &&
      at(r.start) < at(s.start) + s.durationMin * 60_000,
  )?.activityTypeId;
}

/** A recording of a type Weekbeat does not know ("Workout"): the person says what it was, or leaves it out. */
export function UnsortedCard({
  profile,
  recording: r,
  sessions = [],
  onDone,
}: {
  profile: Profile;
  recording: UnsortedRecording;
  sessions?: readonly PlannedSession[];
  onDone: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [activity, setActivity] = useState(() => plannedThen(sessions, r) ?? '');
  const [busy, setBusy] = useState(false);
  const activities = [...activityCatalogue].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  const when = new Intl.DateTimeFormat(localeOf(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(r.start));
  const save = async (chosen: Id | undefined) => {
    setBusy(true);
    try {
      await sortRecording(profile.id, r, chosen);
      onDone(t(chosen ? 'unsorted.saved' : 'unsorted.left'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t('unsorted.title')}</h3>
      <p>
        {t('unsorted.text', {
          device: r.source === GARMIN_SOURCE ? garminAttribution(r.device) : r.source,
          when,
          count: r.durationMin,
          type: r.type,
        })}
      </p>
      <div className="field">
        <label htmlFor={`${id}-activity`}>{t('manualLog.activity')}</label>
        <select id={`${id}-activity`} value={activity} onChange={(e) => setActivity(e.target.value)}>
          <option value="">{t('unsorted.choose')}</option>
          <ActivityOptions activities={activities} hobbies={profile.hobbies} />
        </select>
      </div>
      <div className="actions">
        <button type="button" disabled={busy || !activity} onClick={() => void save(activity)}>
          {t('manualLog.save')}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={() => void save(undefined)}>
          {t('unsorted.leave')}
        </button>
      </div>
    </section>
  );
}
