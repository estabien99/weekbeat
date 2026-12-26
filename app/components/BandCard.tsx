import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ACTIVITY_CATEGORIES,
  ValidationError,
  instrumentOf,
  isMix,
  setGoals,
  toIsoDate,
  type Id,
  type Lang,
  type Profile,
  type WeeklyGoal,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import {
  ACTIVITY,
  CATEGORY,
  activitiesOf,
  bandOf,
  goalsOf,
  knownRound,
  mayCountKm,
  newMember,
  type Member,
} from '../band.ts';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { ActivityOptions } from './ActivityOptions.tsx';

/** "Deine Band" (#210): each activity is a member with a weekly goal of its own; one of them sets the beat. */
export function BandCard({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [members, setMembers] = useState<Member[]>(() => bandOf(profile, lang));
  const [adding, setAdding] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const logs = useLiveQuery(() => db.loggedActivities.where('profileId').equals(profile.id).toArray(), [profile.id]);
  if (!logs) return null;
  const saved = isMix(profile.goals);
  const nameOf = (about: string) =>
    about.startsWith(CATEGORY)
      ? t(`activityCategories.${about.slice(CATEGORY.length)}`)
      : about.startsWith(ACTIVITY)
        ? (activityCatalogue.find((a) => a.id === about.slice(ACTIVITY.length))?.name[lang] ?? about)
        : t('band.wholeWeek');
  const change = (i: number, m: Partial<Member>) => {
    setMessage('');
    setMembers(members.map((x, j) => (j === i ? { ...x, ...m } : x)));
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      await setGoals(db, profile.id, goalsOf(members, profile.goals), toIsoDate(new Date()));
      setError(null);
      setMessage(t('band.saved'));
    } catch (err) {
      setError(
        members.length === 0
          ? t('band.none')
          : err instanceof ValidationError
            ? t(`errors.${err.field}`, { defaultValue: err.message })
            : String(err),
      );
    }
  };
  const taken = new Set(members.map((m) => m.about));
  const free = activityCatalogue.filter((a) => !taken.has(ACTIVITY + a.id));
  return (
    <form className="card" aria-labelledby={`${id}-title`} onSubmit={(e) => void submit(e)} noValidate>
      <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t('band.members')}
      </h3>
      <p className="muted small">{t(saved ? 'band.hint' : 'band.draft')}</p>
      <ul className="band">
        {members.map((m, i) => {
          const name = nameOf(m.about);
          const activities = activitiesOf(m.about);
          const first = activities[0];
          const own = activities.length > 0 && activities.every((a) => a.suggest === 'never');
          const known = m.kind === 'distance' ? knownRound(profile.id, m.about, logs) : undefined;
          return (
            <li key={m.about}>
              <div role="group" aria-label={name}>
                <div className="band-head">
                  <strong>{name}</strong>
                  {first && <span className="muted small">{t(`track.instruments.${instrumentOf(first)}.name`)}</span>}
                </div>
                <div className="row">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    required
                    aria-label={t('band.target', { name })}
                    value={m.target}
                    onChange={(e) => change(i, { target: e.target.value })}
                  />
                  <select
                    aria-label={t('band.unit', { name })}
                    value={m.kind}
                    onChange={(e) => change(i, { kind: e.target.value as WeeklyGoal['kind'] })}
                  >
                    <option value="sessions">{t('profile.goalKinds.sessions')}</option>
                    <option value="minutes">{t('profile.goalKinds.minutes')}</option>
                    {(mayCountKm(m.about) || m.kind === 'distance') && (
                      <option value="distance">{t('profile.goalKinds.distance')}</option>
                    )}
                  </select>
                  <span className="muted">{t('profile.perWeek')}</span>
                </div>
                {m.kind === 'distance' &&
                  (known ? (
                    <p className="muted small">
                      {t('band.known', { km: kmText(known.distanceKm, lang), min: known.durationMin })}
                    </p>
                  ) : (
                    <fieldset className="band-usual">
                      <legend>{t('band.usual')}</legend>
                      <div className="row">
                        <input
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={t('band.usualKm', { name })}
                          value={m.km}
                          onChange={(e) => change(i, { km: e.target.value })}
                        />
                        <span className="muted">{t('band.kmIn')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          aria-label={t('band.usualMin', { name })}
                          value={m.min}
                          onChange={(e) => change(i, { min: e.target.value })}
                        />
                        <span className="muted">{t('profile.goalKinds.minutes')}</span>
                      </div>
                      <p className="muted small">{t('band.usualHint')}</p>
                    </fieldset>
                  ))}
                {own && <p className="muted small">{t('band.own')}</p>}
                <div className="band-foot">
                  <label className="choice">
                    <input
                      type="radio"
                      name={`${id}-lead`}
                      checked={m.lead}
                      onChange={() => {
                        setMessage('');
                        setMembers(members.map((x, j) => ({ ...x, lead: j === i })));
                      }}
                    />
                    <span>{t('band.lead')}</span>
                  </label>
                  <button
                    type="button"
                    className="ghost"
                    aria-label={t('band.remove', { name })}
                    onClick={() => {
                      setMembers(members.filter((_, j) => j !== i));
                      setMessage(t('band.removed', { name }));
                      // The button is gone with its member: keep the focus on the list.
                      heading.current?.focus();
                    }}
                  >
                    {t('band.removeShort')}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="field">
        <label htmlFor={`${id}-add`}>{t('band.add')}</label>
        <div className="row">
          <select id={`${id}-add`} value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">{t('band.pick')}</option>
            <optgroup label={t('band.kinds')}>
              {ACTIVITY_CATEGORIES.filter((c) => !taken.has(CATEGORY + c)).map((c) => (
                <option key={c} value={CATEGORY + c}>
                  {t(`activityCategories.${c}`)}
                </option>
              ))}
            </optgroup>
            <ActivityOptions activities={free} hobbies={profile.hobbies as Id[]} prefix={ACTIVITY} />
          </select>
          <button
            type="button"
            className="ghost"
            disabled={adding === ''}
            onClick={() => {
              setMembers([...members, newMember(adding)]);
              setMessage(t('band.added', { name: nameOf(adding) }));
              setAdding('');
            }}
          >
            {t('band.addButton')}
          </button>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t(saved ? 'common.save' : 'band.start')}</button>
      </div>
      <p role="status" className="ok">
        {message}
      </p>
    </form>
  );
}
