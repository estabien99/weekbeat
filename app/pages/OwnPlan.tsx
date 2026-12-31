import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  OWN_PLAN,
  ValidationError,
  deleteProgramme,
  placeFits,
  programmeOf,
  saveProgramme,
  sessionsAsked,
  type Exercise,
  type Lang,
  type Place,
  type Profile,
  type Programme,
  type Weekday,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { ActivityOptions } from '../components/ActivityOptions.tsx';
import { ConfirmRemove } from '../components/ConfirmRemove.tsx';
import { db } from '../db.ts';
import { sortByName, useExercises } from '../exerciseLibrary.ts';
import { weekdayNames } from '../format.ts';
import { SETTINGS_HASH, meHash } from '../mePages.ts';
import { draftOf, newDay, programmeFrom, type DayDraft, type PlanDraft } from '../ownPlan.ts';
import { SUGGEST_HASH } from '../sunday.ts';

/** "Mein Trainingsplan" (#230): the days of a plan the person wrote; the planner puts them into the week. */
export function OwnPlan({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const saved = useLiveQuery(async () => (await programmeOf(db, profile.id, OWN_PLAN)) ?? null, [profile.id]);
  const places = useLiveQuery(() => db.places.toArray(), []);
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useState('');
  // A new form after removing the plan, not while typing.
  const [round, setRound] = useState(0);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (saved === undefined || !places || !exercises) return null;
  return (
    <section className="stack" aria-labelledby="own-plan-title">
      <p>
        <a href={SETTINGS_HASH}>‹ {t('me.settings')}</a>
      </p>
      <div className="page-head">
        <h2 id="own-plan-title" ref={heading} tabIndex={-1}>
          {t('ownPlan.title')}
        </h2>
        <p className="muted">{t('ownPlan.intro')}</p>
      </div>
      <p role="status" className="ok">
        {message}
      </p>
      {message === t('ownPlan.saved') && (
        <div className="actions">
          <a className="btn" href={SUGGEST_HASH}>
            {t('ownPlan.toWeek')}
          </a>
        </div>
      )}
      <PlanForm
        key={round}
        profile={profile}
        saved={saved ?? undefined}
        places={places}
        exercises={exercises}
        onTyping={() => setMessage('')}
        onSaved={() => {
          setMessage(t('ownPlan.saved'));
          heading.current?.focus();
        }}
        onRemoved={() => {
          setRound(round + 1);
          setMessage(t('ownPlan.removed'));
          heading.current?.focus();
        }}
      />
    </section>
  );
}

function PlanForm({
  profile,
  saved,
  places,
  exercises,
  onTyping,
  onSaved,
  onRemoved,
}: {
  profile: Profile;
  saved?: Programme;
  places: Place[];
  exercises: Exercise[];
  onTyping: () => void;
  onSaved: () => void;
  onRemoved: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const add = useRef<HTMLButtonElement>(null);
  const label = (letter: string) => t('ownPlan.dayName', { letter });
  const [d, setD] = useState<PlanDraft>(() =>
    saved
      ? draftOf(saved)
      : { name: '', perWeek: '2', weekdays: [], days: [newDay([], label, profile.preferredSessionMin)] },
  );
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const change = (over: Partial<PlanDraft>) => {
    setD({ ...d, ...over });
    setError(null);
    onTyping();
  };
  const setDay = (key: string, over: Partial<DayDraft>) =>
    change({ days: d.days.map((x) => (x.key === key ? { ...x, ...over } : x)) });
  const goal = sessionsAsked(profile.goals);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveProgramme(db, programmeFrom(d, profile.id, t('ownPlan.defaultName')));
      setError(null);
      onSaved();
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      setError(t(`errors.${err.field}`, { defaultValue: err.message }));
    }
  };
  return (
    <form className="card" aria-label={t('ownPlan.title')} onSubmit={(e) => void submit(e)} noValidate>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('ownPlan.name')}</label>
        <input
          id={`${id}-name`}
          autoComplete="off"
          maxLength={60}
          placeholder={t('ownPlan.defaultName')}
          value={d.name}
          onChange={(e) => change({ name: e.target.value })}
        />
      </div>

      <h3>{t('ownPlan.days')}</h3>
      <p className="muted small">{t('ownPlan.order')}</p>
      <ul className="plan-days">
        {d.days.map((day, i) => (
          <li key={day.key}>
            <DayFields
              day={day}
              n={i + 1}
              hobbies={profile.hobbies}
              places={places}
              exercises={exercises}
              onChange={(over) => setDay(day.key, over)}
              onRemove={
                d.days.length > 1
                  ? () => {
                      change({ days: d.days.filter((x) => x.key !== day.key) });
                      add.current?.focus();
                    }
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
      <div className="actions">
        <button
          type="button"
          className="ghost"
          ref={add}
          onClick={() => change({ days: [...d.days, newDay(d.days, label)] })}
        >
          {t('ownPlan.addDay')}
        </button>
      </div>

      <div className="field">
        <label htmlFor={`${id}-per`}>{t('ownPlan.perWeek')}</label>
        <input
          id={`${id}-per`}
          type="number"
          inputMode="numeric"
          min={1}
          max={7}
          step={1}
          aria-describedby={Number(d.perWeek) > goal ? `${id}-goal` : undefined}
          value={d.perWeek}
          onChange={(e) => change({ perWeek: e.target.value })}
        />
        {Number(d.perWeek) > goal && (
          <p className="notice" id={`${id}-goal`}>
            {t('ownPlan.goal', { count: goal })} <a href={meHash('mix')}>{t('ownPlan.goalLink')}</a>
          </p>
        )}
      </div>
      <fieldset className="choices">
        <legend>{t('ownPlan.weekdays')}</legend>
        <p className="muted small">{t('ownPlan.weekdaysHint')}</p>
        {weekdayNames(lang).map((name, i) => {
          const w = (i + 1) as Weekday;
          return (
            <label key={w} className="choice">
              <input
                type="checkbox"
                checked={d.weekdays.includes(w)}
                onChange={(e) =>
                  change({ weekdays: e.target.checked ? [...d.weekdays, w] : d.weekdays.filter((x) => x !== w) })
                }
              />
              <span>{name}</span>
            </label>
          );
        })}
      </fieldset>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {removing && saved ? (
        <ConfirmRemove
          text={t('ownPlan.removeQuestion')}
          onYes={async () => {
            await deleteProgramme(db, saved.id);
            onRemoved();
          }}
          onNo={() => setRemoving(false)}
        />
      ) : (
        <div className="actions">
          <button type="submit" className="cta">
            {t('common.save')}
          </button>
          {saved && (
            <button type="button" className="ghost" onClick={() => setRemoving(true)}>
              {t('ownPlan.remove')}
            </button>
          )}
        </div>
      )}
    </form>
  );
}

function DayFields({
  day,
  n,
  hobbies,
  places,
  exercises,
  onChange,
  onRemove,
}: {
  day: DayDraft;
  n: number;
  hobbies: readonly string[];
  places: readonly Place[];
  exercises: readonly Exercise[];
  onChange: (over: Partial<DayDraft>) => void;
  onRemove?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const pick = useRef<HTMLSelectElement>(null);
  const activities = [...activityCatalogue].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  const activity = activityCatalogue.find((a) => a.id === day.activityTypeId);
  const homeless = activity && !placeFits(activity, undefined) && !places.some((p) => placeFits(activity, p));
  const chosen = day.exerciseIds.flatMap((x) => exercises.find((e) => e.id === x) ?? []);
  const rest = sortByName(
    exercises.filter((e) => !day.exerciseIds.includes(e.id)),
    lang,
  );
  const categories = [...new Set(rest.map((e) => e.category))];
  const name = day.name.trim() || t('ownPlan.dayNumber', { n });
  return (
    <div className="subcard" role="group" aria-label={name}>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('ownPlan.day')}</label>
        <input
          id={`${id}-name`}
          autoComplete="off"
          maxLength={40}
          value={day.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-what`}>{t('ownPlan.what')}</label>
        <select
          id={`${id}-what`}
          value={day.activityTypeId}
          onChange={(e) => onChange({ activityTypeId: e.target.value })}
        >
          <ActivityOptions activities={activities} hobbies={hobbies} />
        </select>
        {homeless && (
          <p className="notice">
            {t('ownPlan.noPlace')} <a href="#/orte">{t('nav.places')}</a>
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor={`${id}-min`}>{t('ownPlan.minutes')}</label>
        <input
          id={`${id}-min`}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={day.min}
          onChange={(e) => onChange({ min: e.target.value })}
        />
      </div>
      {chosen.length > 0 && (
        <ol className="plan-exercises" aria-label={t('ownPlan.exercises')}>
          {chosen.map((e) => (
            <li key={e.id}>
              <span>{e.name[lang]}</span>
              <button
                type="button"
                className="ghost"
                aria-label={t('ownPlan.removeExercise', { name: e.name[lang] })}
                onClick={() => {
                  onChange({ exerciseIds: day.exerciseIds.filter((x) => x !== e.id) });
                  pick.current?.focus();
                }}
              >
                {t('band.removeShort')}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="field">
        <label htmlFor={`${id}-ex`}>{t('ownPlan.addExercise')}</label>
        <select
          id={`${id}-ex`}
          ref={pick}
          value=""
          onChange={(e) => e.target.value && onChange({ exerciseIds: [...day.exerciseIds, e.target.value] })}
        >
          <option value="">{t('ownPlan.pickExercise')}</option>
          {categories.map((c) => (
            <optgroup key={c} label={t(`exerciseCategories.${c}`)}>
              {rest
                .filter((e) => e.category === c)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name[lang]}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-note`}>{t('ownPlan.note')}</label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={500}
          placeholder={t('ownPlan.noteExample')}
          value={day.note}
          onChange={(e) => onChange({ note: e.target.value })}
        />
      </div>
      {onRemove && (
        <div className="actions">
          <button type="button" className="ghost" aria-label={t('ownPlan.removeDayLabel', { name })} onClick={onRemove}>
            {t('ownPlan.removeDay')}
          </button>
        </div>
      )}
    </div>
  );
}
