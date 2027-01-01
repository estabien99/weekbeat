import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PAIRS,
  isPaused,
  pairHas,
  type ActivityType,
  type IsoDate,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { recordName, variationsOf } from '../families.ts';
import { bringsOf } from '../brings.ts';
import { recordText, sportRecord } from '../crate.ts';
import { isPlain } from '../plain.ts';
import { SPORT_AMOUNTS, amountOf, type SportAmount } from '../sport.ts';
import { localDateTime, localeOf } from '../format.ts';
import { sportDay, suggestSportDay, type SportDay } from '../sportDays.ts';
import { nextDays } from '../whenDays.ts';
import { ActivityOptions } from './ActivityOptions.tsx';
import { Brings } from './ui/Brings.tsx';
import { WhenDays } from './WhenDays.tsx';

/** Less, normal or more of a sport. */
export function Amount({
  label,
  value,
  onChange,
}: {
  label: string;
  value: SportAmount;
  onChange: (amount: SportAmount) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset className="sport-amount">
      <legend>{label}</legend>
      <div>
        {SPORT_AMOUNTS.map((a) => (
          <label key={a}>
            <input type="radio" name={name} checked={a === value} onChange={() => onChange(a)} />
            <span>{t(`mix.${a}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A sport pulled out of the crate: how much of it, and what it changes; nothing is saved before the tap. */
export function AskedSport({
  activity: first,
  profile,
  today,
  why,
  goal,
  onPlug,
  onBack,
  hear,
}: {
  activity: ActivityType;
  profile: Profile;
  today: string;
  /** Why it is worth a look right now. */
  why?: string;
  /** It helps the goal in front. */
  goal: boolean;
  onPlug: (activity: ActivityType, amount: SportAmount, days: readonly SportDay[]) => void;
  onBack: () => void;
  /** Hears it with what plays already. */
  hear?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  /** The variation, which the person can change here. */
  const [activity, setActivity] = useState(first);
  const kinds = variationsOf(first.id).filter((a) => a.suggest !== 'never');
  const kindId = useId();
  const [amount, setAmount] = useState(amountOf(profile, activity.id));
  const [on, setOn] = useState<readonly IsoDate[]>([]);
  /** The picked day is the app's idea so far (#332); one tap takes it off again. */
  const [touched, setTouched] = useState(false);
  const suggest = activity.suggest !== 'never' && !isPaused(profile, today);
  const [looking, setLooking] = useState(suggest);
  const [found, setFound] = useState<readonly SportDay[]>([]);
  const missing = on.find((d) => !found.some((f) => f.on === d));
  useEffect(() => {
    if (!missing) return undefined;
    let open = true;
    void sportDay(profile, activity.id, missing, localDateTime(new Date())).then(
      (d) => open && setFound((f) => [...f, d]),
    );
    return () => {
      open = false;
    };
  }, [missing, profile, activity.id]);
  useEffect(() => {
    if (!suggest) return undefined;
    let open = true;
    void suggestSportDay(profile, activity.id, nextDays(today), localDateTime(new Date()))
      .then((d) => {
        if (!open || !d) return;
        setFound((f) => [...f.filter((x) => x.on !== d.on), d]);
        setOn((days) => (days.length > 0 ? days : [d.on]));
      })
      .finally(() => open && setLooking(false));
    return () => {
      open = false;
    };
    // Once for each variation: a later change of the profile must not pick days again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity.id]);
  const days = found.filter((f) => on.includes(f.on)).sort((a, b) => a.on.localeCompare(b.on));
  const long = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const record = sportRecord(activity);
  const shown = recordText(record, t, lang);
  const rests = isPaused(profile, today);
  const never = activity.suggest === 'never';
  const pair = isPlain(profile) ? undefined : PAIRS.find((p) => pairHas(p, activity));
  const skill = journeys.find((j) => pair?.journeyIds.includes(j.id));
  return (
    <div className="mixer-lcd crate-asked">
      <h4 className="mixer-name" tabIndex={-1} data-shown={record.id}>
        {rests ? shown.title : t('crate.with', { name: shown.title })}
      </h4>
      <Brings effects={bringsOf(profile, activity.id)} goal={goal} />
      <dl>
        {why && (
          <div>
            <dt>{t('crate.why.title')}</dt>
            <dd>{why[0]!.toLocaleUpperCase(lang) + why.slice(1)}</dd>
          </div>
        )}
        <div>
          <dt>{t('crate.does')}</dt>
          <dd>{shown.does}</dd>
        </div>
      </dl>
      {kinds.length > 1 && !rests && (
        <div className="field">
          <label htmlFor={kindId}>{t('crate.sport.kind')}</label>
          <select
            id={kindId}
            value={activity.id}
            onChange={(e) => {
              setActivity(kinds.find((a) => a.id === e.target.value)!);
              // Its days are looked for anew.
              setFound([]);
              setOn([]);
              setTouched(false);
              setLooking(suggest);
            }}
          >
            {kinds.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name[lang]}
              </option>
            ))}
          </select>
        </div>
      )}
      {skill && <p>{t('crate.sport.pair', { name: skill.name[lang] })}</p>}
      {rests ? (
        <p>{t('mixer.ask.rest')}</p>
      ) : (
        <>
          {!never && <Amount label={t('crate.sport.amount')} value={amount} onChange={setAmount} />}
          <WhenDays
            profile={profile}
            days={nextDays(today)}
            on={on}
            onChange={(d) => {
              setTouched(true);
              setOn(d);
            }}
            text={t('when.sport')}
            suggested={!touched && on.length > 0}
          >
            <div role="status">
              {days.map((d) => (
                <p key={d.on}>
                  {t('when.sportDay', {
                    day: long.format(new Date(`${d.on}T12:00`)),
                    time: d.time,
                    count: d.durationMin,
                  })}
                </p>
              ))}
              {days.some((d) => d.goalMet) && <p className="small">{t('now.goalMetDay')}</p>}
            </div>
          </WhenDays>
          {on.length === 0 && <p>{t(never ? 'crate.sport.never' : 'crate.sport.hint')}</p>}
        </>
      )}
      <div className="mixer-acts">
        {!rests && (
          <button
            type="button"
            className="main"
            disabled={looking || missing !== undefined}
            onClick={() => onPlug(activity, never ? 'normal' : amount, days)}
          >
            {t(isPlain(profile) ? 'mixer.plugInPlain' : 'mixer.plugIn')}
          </button>
        )}
        {hear}
        <button type="button" onClick={onBack}>
          {t('crate.putBack')}
        </button>
      </div>
    </div>
  );
}

/** Every sport by name, for those who know what they want; the button opens it, so arrow keys can look around. */
export function SportPicker({
  sports,
  onPick,
}: {
  sports: readonly ActivityType[];
  onPick: (activity: ActivityType) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [picked, setPicked] = useState('');
  const activity = sports.find((a) => a.id === picked);
  const sorted = [...sports].sort((a, b) => recordName(a)[lang].localeCompare(recordName(b)[lang], lang));
  if (sports.length === 0) return null;
  return (
    <div className="sport-picker">
      <label htmlFor={id}>{t('crate.sport.all')}</label>
      <div>
        <select id={id} value={activity ? picked : ''} onChange={(e) => setPicked(e.target.value)}>
          <option value="">{t('crate.sport.choose')}</option>
          <ActivityOptions activities={sorted} hobbies={[]} name={(a) => recordName(a)[lang]} />
        </select>
        {activity && (
          <button type="button" className="ghost" onClick={() => onPick(activity)}>
            {t('crate.look', { name: recordName(activity)[lang] })}
          </button>
        )}
      </div>
    </div>
  );
}
