import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ACTIVITY_CATEGORIES,
  MAX_COLLECT_GOALS,
  NUMBER_PER_DAY,
  ValidationError,
  YEAR_UNITS,
  addMicroSet,
  collectProgress,
  endCollectGoal,
  isPaused,
  removePracticeSet,
  saveCollectGoal,
  suggestCollect,
  toIsoDate,
  type CollectGoal,
  type CollectInput,
  type CollectProgress,
  type Lang,
  type NumberGoal,
  type Profile,
  type YearUnit,
} from '../../core/index.ts';
import { ACTIVITY, CATEGORY } from '../band.ts';
import {
  NUMBER_HASH,
  YEAR_HASH,
  collectInput,
  collectName,
  collectSo,
  numberExercises,
  typedAmount,
  yearActivities,
  yearFilter,
  yearFits,
} from '../collect.ts';
import { ActivityOptions } from '../components/ActivityOptions.tsx';
import { ConfirmRemove } from '../components/ConfirmRemove.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { db } from '../db.ts';
import { localDateTime } from '../format.ts';
import { PATH_HASH, padHash } from '../pathPages.ts';
import { useDateText } from '../useDateText.ts';

/** "Sammelziele" (#230): so much in a year, or so many repetitions. They only count what was done; no plan changes. */
export function Collect({ profile, hash }: { profile: Profile; hash: string }) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(hash === YEAR_HASH || hash === NUMBER_HASH);
  const [message, setMessage] = useState('');
  /** The goal that was just set: its pad is on the mixer now. */
  const [fresh, setFresh] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const data = useLiveQuery(async () => {
    const [logs, sets, blocks] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { logs, sets, blocks };
  }, [profile.id]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!data) return null;
  const today = toIsoDate(new Date());
  const input = collectInput(profile, today, data);
  const goals = profile.collectGoals ?? [];
  const full = goals.length >= MAX_COLLECT_GOALS;
  // The button or form that was used is gone: go on reading from the top.
  const say = (text: string, id?: string) => {
    setFresh(id);
    setAdding(false);
    setMessage(text);
    heading.current?.focus();
  };
  return (
    <section className="stack" aria-labelledby="collect-title">
      <p>
        <a href={PATH_HASH}>‹ {t('track.back')}</a>
      </p>
      <div className="page-head">
        <h2 id="collect-title" ref={heading} tabIndex={-1}>
          {t('collect.title')}
        </h2>
        <p className="muted">{t('collect.intro')}</p>
      </div>
      <p role="status" className="ok">
        {message}
      </p>
      {fresh && (
        <p>
          <a href={padHash(`collect:${fresh}`)}>{t('mixer.see')}</a>
        </p>
      )}
      {goals.map((g) => (
        <GoalCard key={g.id} progress={collectProgress(g, input)} profile={profile} today={today} onDone={say} />
      ))}
      {full ? (
        <p className="muted">{t('collect.full', { max: MAX_COLLECT_GOALS })}</p>
      ) : adding || goals.length === 0 ? (
        <NewGoal
          input={input}
          kind={hash === NUMBER_HASH ? 'number' : 'year'}
          onSaved={(id) => say(t('collect.saved'), id)}
          onCancel={goals.length > 0 ? () => say('') : undefined}
        />
      ) : (
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setMessage('');
              setFresh(undefined);
              setAdding(true);
            }}
          >
            {t('collect.another')}
          </button>
        </div>
      )}
    </section>
  );
}

const useErrorText = () => {
  const { t } = useTranslation();
  return (e: unknown) => {
    if (!(e instanceof ValidationError)) throw e;
    return t(`errors.${e.field}`, { defaultValue: e.message });
  };
};

function GoalCard({
  progress,
  profile,
  today,
  onDone,
}: {
  progress: CollectProgress;
  profile: Profile;
  today: string;
  onDone: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const id = useId();
  const errorText = useErrorText();
  const [open, setOpen] = useState<'change' | 'end'>();
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const { goal, done, reached, state } = progress;
  const name = collectName(t, lang, goal);
  const isAim = [profile.aim, ...(profile.waitingAims ?? [])].some((a) => a?.collectId === goal.id);
  const paused = isPaused(profile, today);
  const running = state === 'running' && !reached;
  const change = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveCollectGoal(db, profile.id, { ...goal, target: typedAmount(target) }, today);
      onDone(t('collect.changed'));
      setOpen(undefined);
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <article className="card stack collect" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{name}</h3>
      <div>
        <progress max={goal.target} value={done} aria-hidden="true" />
        <p>
          <strong>{collectSo(t, lang, goal, done)}</strong>
        </p>
        <p className="muted small">
          {goal.kind !== 'year'
            ? t('collect.since', { date: date(goal.since) })
            : t(state === 'running' ? 'collect.inYear' : `collect.${state}`, { year: goal.year })}
        </p>
      </div>
      {reached && <p className="ok">{t('collect.reached')}</p>}
      {running && paused && <p>{t('collect.paused')}</p>}
      {goal.kind === 'number' && running && !paused && (
        <AddSet goal={goal} profile={profile} today={progress.today ?? 0} />
      )}
      {open === 'change' ? (
        <form className="stack" onSubmit={(e) => void change(e)} noValidate>
          <div className="field">
            <label htmlFor={`${id}-t`}>{t(`collect.target.${goal.kind === 'number' ? 'number' : goal.unit}`)}</label>
            <input
              id={`${id}-t`}
              inputMode="numeric"
              autoComplete="off"
              value={target}
              {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {})}
              onChange={(e) => {
                setTarget(e.target.value);
                setError('');
              }}
            />
          </div>
          {error && (
            <p className="error" role="alert" id={`${id}-error`}>
              {error}
            </p>
          )}
          <div className="actions">
            <button type="submit" className="cta">
              {t('common.save')}
            </button>
            <button type="button" className="ghost" onClick={() => setOpen(undefined)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : open === 'end' ? (
        <ConfirmRemove
          text={[t('collect.endAsk', { name }), isAim ? t('collect.endsAim') : ''].join(' ').trim()}
          onNo={() => setOpen(undefined)}
          onYes={async () => {
            await endCollectGoal(db, profile.id, goal.id, today);
            onDone(t('collect.ended'));
          }}
        />
      ) : (
        <div className="actions">
          {state !== 'over' && (
            <button
              type="button"
              className="ghost"
              aria-label={t('collect.changeLabel', { name })}
              onClick={() => {
                setTarget(String(goal.target));
                setError('');
                setOpen('change');
              }}
            >
              {t('collect.change')}
            </button>
          )}
          <button
            type="button"
            className="ghost"
            aria-label={t('collect.endLabel', { name })}
            onClick={() => setOpen('end')}
          >
            {t('collect.end')}
          </button>
        </div>
      )}
    </article>
  );
}

/** Enters a set of the goal's exercise, with the repetitions the person did. */
function AddSet({ goal, profile, today }: { goal: NumberGoal; profile: Profile; today: number }) {
  const { t } = useTranslation();
  const id = useId();
  const errorText = useErrorText();
  const [reps, setReps] = useState('');
  const [last, setLast] = useState<{ id: string; reps: number }>();
  const [error, setError] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const n = typedAmount(reps);
      const set = await addMicroSet(db, {
        profileId: profile.id,
        exerciseId: goal.exerciseId,
        at: localDateTime(new Date()),
        reps: n,
        source: 'tap',
      });
      setLast({ id: set, reps: n });
      setReps('');
    } catch (err) {
      setLast(undefined);
      setError(errorText(err));
    }
  };
  return (
    <form className="stack" onSubmit={(e) => void add(e)} noValidate>
      <div className="field">
        <label htmlFor={`${id}-reps`}>{t('collect.reps')}</label>
        <input
          id={`${id}-reps`}
          inputMode="numeric"
          autoComplete="off"
          value={reps}
          {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {})}
          onChange={(e) => {
            setReps(e.target.value);
            setError('');
          }}
        />
        <p className="muted small">{t('practice.neverToFailure')}</p>
      </div>
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="cta">
          {t('collect.add')}
        </button>
        {last && (
          <button
            type="button"
            className="ghost"
            onClick={() => void removePracticeSet(db, last.id).then(() => setLast(undefined))}
          >
            {t('collect.undo')}
          </button>
        )}
      </div>
      <div role="status">
        {last && <p className="ok">{t('collect.added', { count: last.reps })}</p>}
        {today > 0 && (
          <p className="muted small">
            {today >= NUMBER_PER_DAY
              ? t('collect.todayFull')
              : t('collect.today', { done: today, max: NUMBER_PER_DAY })}
          </p>
        )}
      </div>
    </form>
  );
}

/** Months from which a new year goal starts with the next year. */
const NEXT_YEAR_FROM = 12;

function NewGoal({
  input,
  kind: first,
  onSaved,
  onCancel,
}: {
  input: CollectInput;
  kind: CollectGoal['kind'];
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const errorText = useErrorText();
  const { profile, today } = input;
  const now = Number(today.slice(0, 4));
  const exercises = numberExercises().sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  const [kind, setKind] = useState(first);
  const [year, setYear] = useState(Number(today.slice(5, 7)) >= NEXT_YEAR_FROM ? now + 1 : now);
  const liked = yearActivities('km').find((a) => profile.hobbies.includes(a.id));
  const [unit, setUnit] = useState<YearUnit>(liked ? 'km' : 'days');
  const [about, setAbout] = useState(liked ? ACTIVITY + liked.id : '');
  const [exerciseId, setExerciseId] = useState('push-up');
  /** What the person typed; until then the suggestion stands in the field. */
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState<{ field: string; text: string }>();
  const fits = yearFits(unit, about);
  const draft =
    kind === 'number'
      ? { kind: 'number' as const, exerciseId }
      : { kind: 'year' as const, year, unit, ...yearFilter(about) };
  const suggested = kind === 'number' || fits ? suggestCollect(draft, input) : undefined;
  const target = typed ?? (suggested === undefined ? '' : String(suggested));
  /** Another kind of goal, another amount: a typed number would no longer fit. */
  const change = (set: () => void) => {
    set();
    setTyped(undefined);
    setError(undefined);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (kind === 'year' && !fits) {
      setError({ field: 'activity', text: t('errors.activity') });
      return;
    }
    const amount = { id: crypto.randomUUID(), target: typedAmount(target) };
    const goal: CollectGoal = draft.kind === 'number' ? { ...draft, ...amount, since: today } : { ...draft, ...amount };
    try {
      await saveCollectGoal(db, profile.id, goal, today);
      onSaved(goal.id);
    } catch (err) {
      setError({ field: 'target', text: errorText(err) });
    }
  };
  const bad = (field: string) =>
    error?.field === field ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
  return (
    <form className="card stack" aria-labelledby={`${id}-title`} onSubmit={(e) => void submit(e)} noValidate>
      <h3 id={`${id}-title`}>{t('collect.new')}</h3>
      <Segmented
        label={t('collect.kind')}
        options={(['year', 'number'] as const).map((value) => ({ value, text: t(`collect.kinds.${value}`) }))}
        value={kind}
        onChange={(k) => change(() => setKind(k))}
      />
      {kind === 'year' ? (
        <>
          <Segmented
            label={t('collect.year')}
            options={[now, now + 1].map((value) => ({ value, text: String(value) }))}
            value={year}
            onChange={(y) => change(() => setYear(y))}
          />
          <div className="field">
            <label htmlFor={`${id}-u`}>{t('collect.unit')}</label>
            <select id={`${id}-u`} value={unit} onChange={(e) => change(() => setUnit(e.target.value as YearUnit))}>
              {YEAR_UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`collect.units.${u}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-a`}>{t('collect.about')}</label>
            <select
              id={`${id}-a`}
              value={fits ? about : ''}
              {...bad('activity')}
              onChange={(e) => change(() => setAbout(e.target.value))}
            >
              <option value="">{t(unit === 'km' ? 'collect.pick' : 'collect.all')}</option>
              <optgroup label={t('band.kinds')}>
                {ACTIVITY_CATEGORIES.filter((c) => yearFits(unit, CATEGORY + c)).map((c) => (
                  <option key={c} value={CATEGORY + c}>
                    {t(`activityCategories.${c}`)}
                  </option>
                ))}
              </optgroup>
              <ActivityOptions activities={yearActivities(unit)} hobbies={profile.hobbies} prefix={ACTIVITY} />
            </select>
          </div>
        </>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-e`}>{t('collect.exercise')}</label>
          <select id={`${id}-e`} value={exerciseId} onChange={(e) => change(() => setExerciseId(e.target.value))}>
            {exercises.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name[lang]}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-t`}>{t(`collect.target.${kind === 'number' ? 'number' : unit}`)}</label>
        <input
          id={`${id}-t`}
          inputMode="numeric"
          autoComplete="off"
          value={target}
          {...bad('target')}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(undefined);
          }}
        />
        {typed === undefined && suggested !== undefined && <p className="muted small">{t('collect.suggested')}</p>}
      </div>
      <p className="muted small">
        {t(kind === 'number' ? 'collect.numberHow' : 'collect.yearHow', { max: NUMBER_PER_DAY })}
      </p>
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error.text}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="cta">
          {t('common.save')}
        </button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
