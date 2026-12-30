import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  correctLog,
  removeLog,
  toIsoDate,
  type IsoDate,
  type Lang,
  type LoggedActivity,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { optionalNumber } from '../memberships.ts';
import { DistanceField } from './DistanceField.tsx';
import { hasDistance, kmText } from '../distance.ts';
import { ConfirmRemove } from './ConfirmRemove.tsx';
import { ActivityOptions } from './ActivityOptions.tsx';
import { StartEnd } from './StartEnd.tsx';
import { useStartEnd } from '../useStartEnd.ts';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Corrects a logged activity (looking back, issue #65): activity, day, time and length, or removes it when it was
 * logged by mistake. The times are what is mostly wrong, so they stand open; activity and day wait behind "Ändern"
 * (#314). Only logs made in Weekbeat come here; a device recording stays as it came. A log never lies in the future.
 */
export function LogEditor({
  profile,
  log,
  days,
  onDone,
  onCancel,
}: {
  profile: Profile;
  log: LoggedActivity;
  /** Days that can be picked (the shown week up to today). */
  days: readonly IsoDate[];
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'short' });
  const activities = [...activityCatalogue].sort(
    (a, b) =>
      Number(profile.hobbies.includes(b.id)) - Number(profile.hobbies.includes(a.id)) ||
      a.name[lang].localeCompare(b.name[lang], lang),
  );
  const [activity, setActivity] = useState(log.activityTypeId);
  const [day, setDay] = useState(log.start.slice(0, 10));
  const times = useStartEnd(log.start.slice(11, 16), log.durationMin);
  const [other, setOther] = useState(false);
  const activityRef = useRef<HTMLSelectElement>(null);
  const [km, setKm] = useState(log.distanceKm === undefined ? '' : kmText(log.distanceKm, lang));
  const withKm = hasDistance(activity);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (other) activityRef.current?.focus();
  }, [other]);

  const dayText = (iso: IsoDate) => dayFmt.format(new Date(`${iso}T12:00`));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const now = new Date();
    const start = `${day}T${times.time}`;
    if (start > `${toIsoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`) {
      setError(t('errors.future'));
      return;
    }
    if (times.problem) {
      setError(t(times.problem));
      return;
    }
    try {
      await correctLog(db, log.id, {
        activityTypeId: activity,
        start,
        durationMin: times.duration ?? Number.NaN,
        distanceKm: withKm ? optionalNumber(km) : undefined,
      });
      onDone(t('logEditor.changed'));
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };

  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t('logEditor.title')}
      </h4>
      {other ? (
        <>
          <div className="field">
            <label htmlFor={`${id}-activity`}>{t('manualLog.activity')}</label>
            <select
              ref={activityRef}
              id={`${id}-activity`}
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
            >
              <ActivityOptions activities={activities} hobbies={profile.hobbies} />
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-day`}>{t('manualLog.day')}</label>
            <select id={`${id}-day`} value={day} onChange={(e) => setDay(e.target.value)}>
              {(days.includes(day) ? days : [day, ...days]).map((d) => (
                <option key={d} value={d}>
                  {dayText(d)}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : (
        <div className="log-what">
          <p>
            {activities.find((a) => a.id === activity)?.name[lang] ?? activity}
            <br />
            <span className="muted">{dayText(day)}</span>
          </p>
          <button type="button" className="ghost" aria-label={t('logEditor.otherLabel')} onClick={() => setOther(true)}>
            {t('logEditor.other')}
          </button>
        </div>
      )}
      <StartEnd times={times} onChange={() => setError(null)}>
        {withKm && <DistanceField value={km} onChange={setKm} />}
      </StartEnd>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {removing ? (
        <ConfirmRemove
          text={t('logEditor.removeQuestion')}
          onYes={async () => {
            await removeLog(db, log.id);
            onDone(t('logEditor.removed'));
          }}
          onNo={() => setRemoving(false)}
        />
      ) : (
        <>
          <div className="actions">
            <button type="submit">{t('common.save')}</button>
            <button type="button" className="ghost" onClick={onCancel}>
              {t('common.cancel')}
            </button>
          </div>
          <button type="button" className="quiet" onClick={() => setRemoving(true)}>
            {t('logEditor.remove')}
          </button>
        </>
      )}
    </form>
  );
}
