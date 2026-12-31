import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AIM_KINDS,
  NAME_MAX,
  addDays,
  markStep,
  type AimKind,
  type Id,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { NUMBER_UNITS, sportOf, type AimDraft } from '../aim.ts';
import { typedAmount } from '../collect.ts';
import { ActivityOptions } from './ActivityOptions.tsx';
import { NumberFields } from './NumberFields.tsx';

/** "Was willst du?" (#288): one tap says what kind of goal it is, and at most a line more what it is about. */
export function AimFields({
  value,
  onChange,
  likes,
  today,
  label,
  more = false,
  profile,
  error,
}: {
  value: AimDraft | undefined;
  onChange: (draft: AimDraft) => void;
  /** What the person likes: first in every list. */
  likes: readonly Id[];
  today: string;
  /** Id of the heading that asks the question. */
  label: string;
  /** Also offers until, with and a day to look again; the setup keeps it short. */
  more?: boolean;
  /** Whose goal it is: a number then goes by what they did lately. */
  profile?: Profile;
  error?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const choose = (kind: AimKind) =>
    onChange({
      ...value,
      kind,
      ...(kind === 'number'
        ? { counts: value?.counts ?? NUMBER_UNITS[0], target: value?.target ?? '', span: value?.span ?? 'year' }
        : {}),
    });
  return (
    <div className="stack">
      <div className="choices aim-kinds" role="radiogroup" aria-labelledby={label}>
        {AIM_KINDS.map((kind) => (
          <div key={kind}>
            <label className="choice">
              <input type="radio" name={id} checked={value?.kind === kind} onChange={() => choose(kind)} />
              <span>
                <strong>{t(`aim.kinds.${kind}.name`)}</strong>
                <span className="style-text">{t(`aim.kinds.${kind}.text`)}</span>
              </span>
            </label>
            {value?.kind === kind && (
              <About value={value} onChange={onChange} likes={likes} today={today} profile={profile} error={error} />
            )}
          </div>
        ))}
      </div>
      {more && value && (
        <details className="setup-hours" open={!!(value.with || value.lookAgainOn) || undefined}>
          <summary>{t(value.kind === 'day' || value.kind === 'number' ? 'aim.moreWith' : 'aim.more')}</summary>
          <div className="stack">
            {value.kind !== 'day' && value.kind !== 'number' && (
              <Day
                label={t('aim.untilLabel')}
                value={value.until}
                min={addDays(today, 1)}
                onChange={(until) => onChange({ ...value, until })}
              />
            )}
            <Words
              label={t('aim.withLabel')}
              value={value.with}
              onChange={(who) => onChange({ ...value, with: who })}
            />
            <Day
              label={t('aim.lookLabel')}
              value={value.lookAgainOn}
              min={addDays(today, 1)}
              onChange={(lookAgainOn) => onChange({ ...value, lookAgainOn })}
            />
          </div>
        </details>
      )}
    </div>
  );
}

/** The one thing a kind of goal still needs. */
function About({
  value,
  onChange,
  likes,
  today,
  profile,
  error,
}: {
  value: AimDraft;
  onChange: (draft: AimDraft) => void;
  likes: readonly Id[];
  today: string;
  profile?: Profile | undefined;
  error?: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const byName = <T extends { name: Record<Lang, string> }>(list: readonly T[]) =>
    [...list].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  const bad = error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
  const journey = value.kind === 'skill' ? journeys.find((j) => j.id === value.journeyId) : undefined;
  const last = journey && markStep(journey);
  const markOf = last && exerciseLibrary.find((e) => e.id === last.exerciseId);
  const sport = (label: string, first: string) => (
    <div className="field">
      <label htmlFor={`${id}-sport`}>{label}</label>
      <select
        id={`${id}-sport`}
        value={value.activityTypeId ?? ''}
        {...(value.kind === 'sport' ? bad : {})}
        onChange={(e) => onChange({ ...value, activityTypeId: e.target.value || undefined })}
      >
        <option value="">{first}</option>
        <ActivityOptions activities={byName(activityCatalogue)} hobbies={likes} />
      </select>
    </div>
  );
  const fields = {
    sport: () => sport(t('aim.which.sport'), t('aim.pick')),
    day: () => (
      <>
        <Day
          label={t('aim.which.day')}
          value={value.until}
          min={addDays(today, 1)}
          onChange={(until) => onChange({ ...value, until })}
          {...bad}
        />
        <Words label={t('aim.which.name')} value={value.name} onChange={(name) => onChange({ ...value, name })} />
        {sport(t('aim.which.dayWith'), t('aim.noSport'))}
      </>
    ),
    skill: () => (
      <div className="field">
        <label htmlFor={`${id}-skill`}>{t('aim.which.skill')}</label>
        <select
          id={`${id}-skill`}
          value={value.journeyId ?? ''}
          {...bad}
          // Another skill, another number.
          onChange={(e) => onChange({ ...value, journeyId: e.target.value || undefined, mark: undefined })}
        >
          <option value="">{t('aim.pick')}</option>
          {byName(journeys).map((j) => (
            <option key={j.id} value={j.id}>
              {j.name[lang]}
            </option>
          ))}
        </select>
        {sportOf(value) && <p className="muted small">{t('aim.swim')}</p>}
        {markOf && (
          <>
            <label htmlFor={`${id}-mark`}>
              {t(markOf.hold ? 'aim.mark.seconds' : 'aim.mark.reps', { name: markOf.name[lang] })}
            </label>
            <input
              id={`${id}-mark`}
              inputMode="numeric"
              autoComplete="off"
              value={value.mark ?? ''}
              {...(value.journeyId ? bad : {})}
              onChange={(e) => onChange({ ...value, mark: e.target.value })}
            />
            <p className="muted small">{t('aim.mark.hint')}</p>
          </>
        )}
      </div>
    ),
    number: () => (
      <NumberFields
        value={value}
        onChange={onChange}
        likes={likes}
        today={today}
        profile={profile}
        bad={typedAmount(value.target ?? '') >= 1 ? {} : bad}
        day={
          <Day
            label={t('aim.which.day')}
            value={value.until}
            min={addDays(today, 1)}
            onChange={(until) => onChange({ ...value, until })}
            {...(typedAmount(value.target ?? '') >= 1 ? bad : {})}
          />
        }
      />
    ),
  };
  const kind = value.kind;
  if (kind === 'fitter' || kind === 'week' || kind === 'open') return null;
  return (
    <div className="aim-about stack">
      {fields[kind]()}
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

function Day({
  label,
  value,
  min,
  onChange,
  ...aria
}: {
  label: string;
  value: string | undefined;
  min: string;
  onChange: (day: string | undefined) => void;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="date"
        min={min}
        value={value ?? ''}
        {...aria}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    </div>
  );
}

function Words({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (text: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        autoComplete="off"
        maxLength={NAME_MAX}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
