import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, logActivity, toIsoDate, weekOf, type Id, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { optionalNumber } from '../memberships.ts';
import { ActivityOptions } from './ActivityOptions.tsx';
import { DistanceField } from './DistanceField.tsx';
import { hasDistance } from '../distance.ts';
import { who } from '../person.ts';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Logs something that was not planned and has no place (a walk, a ride to work). Days are this week up to today
 * unless the week view passes the days of a past week (adding what was forgotten); a log never lies in the future.
 * Saved on this device only.
 */
export function ManualLogForm({
  profile,
  days: dayList,
  day: initialDay,
  onDone,
  onCancel,
}: {
  profile: Profile;
  /** Days that can be picked; default this week up to today. */
  days?: readonly string[];
  /** The day picked first; default today (or the last of `days`). */
  day?: string;
  /** `id` is the new log. */
  onDone: (text: string, id: Id) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [now] = useState(() => new Date());
  const today = toIsoDate(now);
  const days =
    dayList ??
    weekOf(now)
      .map(toIsoDate)
      .filter((d) => d <= today);
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'short' });
  const activities = [...activityCatalogue].sort(
    (a, b) =>
      Number(profile.hobbies.includes(b.id)) - Number(profile.hobbies.includes(a.id)) ||
      a.name[lang].localeCompare(b.name[lang], lang),
  );
  const [activity, setActivity] = useState(activities[0]?.id ?? '');
  const [day, setDay] = useState(() => initialDay ?? (days.includes(today) ? today : (days.at(-1) ?? today)));
  const [time, setTime] = useState(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
  const [duration, setDuration] = useState(String(profile.preferredSessionMin ?? ''));
  const [km, setKm] = useState('');
  const withKm = hasDistance(activity);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => heading.current?.focus(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const start = `${day}T${time}`;
    if (start > `${today}T${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`) {
      setError(t('errors.future'));
      return;
    }
    try {
      const log = await logActivity(db, {
        profileId: profile.id,
        activityTypeId: activity,
        start,
        durationMin: optionalNumber(duration) ?? Number.NaN,
        ...(withKm && km.trim() ? { distanceKm: optionalNumber(km) } : {}),
      });
      onDone(t('manualLog.done'), log.id);
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };

  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t('manualLog.title', who(profile))}
      </h4>
      <div className="field">
        <label htmlFor={`${id}-activity`}>{t('manualLog.activity')}</label>
        <select id={`${id}-activity`} value={activity} onChange={(e) => setActivity(e.target.value)}>
          <ActivityOptions activities={activities} hobbies={profile.hobbies} />
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-day`}>{t('manualLog.day')}</label>
        <select id={`${id}-day`} value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayFmt.format(new Date(`${d}T12:00`))}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <label className="inline" htmlFor={`${id}-time`}>
          <span>{t('manualLog.time')}</span>
          <input id={`${id}-time`} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className="inline" htmlFor={`${id}-duration`}>
          <span>{t('manualLog.duration')}</span>
          <input
            id={`${id}-duration`}
            inputMode="numeric"
            autoComplete="off"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        {withKm && <DistanceField value={km} onChange={setKm} />}
      </div>
      <p className="muted small">{t('manualLog.hint')}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('manualLog.save')}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
