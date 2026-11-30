import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  WORKOUT_TEMPLATES,
  completeSession,
  doseFor,
  setSessionLength,
  type Exercise,
  type Id,
  type Lang,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { Chips } from '../components/ui/Chips.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { db } from '../db.ts';
import { exerciseHash, useExercises } from '../exerciseLibrary.ts';
import { LENGTH_CHOICES } from '../workout.ts';

type Mode = 'overview' | 'run' | 'finished';

/**
 * A built-in workout (issue #64): its exercises with muscle groups and easier variants, the dose from the sourced
 * `dose` rules, the length, and a simple guided run-through that logs the session at the end.
 */
export function Workout({ sessionId }: { sessionId: Id }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const session = useLiveQuery(async () => (await db.plannedSessions.get(sessionId)) ?? null, [sessionId]);
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<Mode>('overview');
  const [step, setStep] = useState({ index: 0, set: 1 });
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [ownLength, setOwnLength] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const loaded = session !== undefined && exercises !== undefined;
  // Each view starts at its heading (useLiveQuery data is undefined on the first render).
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded, mode, step.index]);
  useEffect(() => {
    if (mode !== 'run') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  const template = WORKOUT_TEMPLATES.find((w) => w.id === session?.workout?.templateId);
  useEffect(() => {
    document.title = t('app.pageTitle', { page: template?.name[lang] ?? t('workout.title') });
  }, [template, lang, t]);

  if (!loaded) return null;
  const back = (
    <p>
      <a href="#/">‹ {t('workout.back')}</a>
    </p>
  );
  if (!session || !session.workout || !template) {
    return (
      <section aria-labelledby="workout-title" className="stack">
        {back}
        <h2 id="workout-title" ref={heading} tabIndex={-1}>
          {t('workout.title')}
        </h2>
        <p>{t('workout.notFound')}</p>
      </section>
    );
  }

  const byId = new Map(exercises.map((e) => [e.id, e]));
  const list = session.workout.exerciseIds.flatMap((id) => byId.get(id) ?? []);
  const name = template.name[lang];
  const dose = list[0] ? doseFor(list[0].category, knowledgeRules) : undefined;
  const sets = dose?.sets;
  const reserve = dose?.repsInReserve;
  const sourceRule = knowledgeRules.find((r) => r.id === dose?.ruleIds[0]);
  const equipment = [...new Set(list.flatMap((e) => e.equipment))].filter((q) => q !== 'none');
  const done = session.status === 'done';

  const doseLine = (
    <>
      {sets && <p>{t('workout.sets', { min: sets.min, max: sets.max })}</p>}
      {reserve && <p>{t('workout.effort', { min: reserve.min, max: reserve.max })}</p>}
    </>
  );
  const stopNote = <p className="notice">{t('workout.stopOnPain')}</p>;
  const easierOf = (e: Exercise) => {
    const easier = e.easierId ? byId.get(e.easierId) : undefined;
    return (
      easier && (
        <p className="muted small">
          {t('workout.easier')} <a href={exerciseHash(easier.id)}>{easier.name[lang]}</a>
        </p>
      )
    );
  };

  const saveLength = async (min: number) => {
    setError('');
    try {
      await setSessionLength(db, session.id, min);
      setStatus(t('workout.lengthSaved', { count: min }));
    } catch {
      setError(t('errors.sessionMin'));
    }
  };

  if (mode === 'run') {
    const current = list[step.index]!;
    const last = step.index === list.length - 1;
    const next = () => (last ? setMode('finished') : setStep({ index: step.index + 1, set: 1 }));
    const elapsed = Math.floor((now - startedAt) / 60_000);
    return (
      <section aria-labelledby="workout-title" className="stack workout">
        <h2 id="workout-title" ref={heading} tabIndex={-1}>
          {t('workout.runTitle', { name, n: step.index + 1, total: list.length })}
        </h2>
        <p className="muted">{t('workout.elapsed', { elapsed, total: session.durationMin })}</p>
        <section className="card stack" aria-labelledby="workout-current">
          <h3 id="workout-current">{current.name[lang]}</h3>
          {current.sides && <p className="muted">{t(`exercises.sides.${current.sides}`)}</p>}
          <ol className="steps">
            {current.steps[lang].map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {easierOf(current)}
        </section>
        <section className="card stack" aria-labelledby="workout-set">
          <h3 id="workout-set">
            {sets ? t('workout.setOf', { set: step.set, min: sets.min, max: sets.max }) : t('workout.setPlain')}
          </h3>
          {reserve && <p>{t('workout.effort', { min: reserve.min, max: reserve.max })}</p>}
          <p className="muted">{t('workout.rest')}</p>
          <div className="actions">
            <button
              type="button"
              className="cta"
              onClick={() =>
                sets && step.set >= sets.max ? next() : setStep({ index: step.index, set: step.set + 1 })
              }
            >
              {t('workout.setDone')}
            </button>
            {(!sets || step.set > sets.min) && (
              <button type="button" onClick={next}>
                {last ? t('workout.finish') : t('workout.nextExercise')}
              </button>
            )}
            <button type="button" className="ghost" onClick={() => setMode('finished')}>
              {t('workout.stop')}
            </button>
          </div>
        </section>
        {stopNote}
      </section>
    );
  }

  if (mode === 'finished') {
    return (
      <section aria-labelledby="workout-title" className="stack workout">
        <h2 id="workout-title" ref={heading} tabIndex={-1}>
          {t('workout.finishedTitle')}
        </h2>
        <p>{t('workout.finishedText', { name })}</p>
        <div className="actions">
          {!done && (
            <button
              type="button"
              className="cta"
              onClick={async () => {
                await completeSession(db, session.id);
                location.hash = '#/';
              }}
            >
              {t('workout.log')}
            </button>
          )}
          <a className="btn" href="#/">
            {t('workout.back')}
          </a>
        </div>
      </section>
    );
  }

  const preset = LENGTH_CHOICES.find((c) => c === session.durationMin);
  return (
    <article aria-labelledby="workout-title" className="stack workout">
      {back}
      <h2 id="workout-title" ref={heading} tabIndex={-1}>
        {name}
      </h2>
      <p className="muted">
        {[
          t('today.minutes', { count: session.durationMin }),
          t('workout.exerciseCount', { count: list.length }),
          equipment.length ? equipment.map((q) => t(`equipment.${q}`)).join(', ') : t('equipment.none'),
        ].join(' · ')}
      </p>
      <p role="status" className="ok">
        {status}
      </p>

      {!done && (
        <section className="card stack" aria-labelledby="workout-length">
          <h3 id="workout-length">{t('workout.length')}</h3>
          <Segmented
            label={t('workout.length')}
            options={LENGTH_CHOICES.map((c) => ({ value: c, text: t('today.minutes', { count: c }) }))}
            value={preset ?? (0 as number)}
            onChange={(v) => void saveLength(v)}
          />
          <form
            className="inline-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void saveLength(Number(ownLength));
            }}
          >
            <div className="field">
              <label htmlFor="workout-own-length">{t('workout.ownLength')}</label>
              <input
                id="workout-own-length"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={ownLength}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'workout-length-error' : undefined}
                onChange={(e) => setOwnLength(e.target.value)}
              />
            </div>
            <button type="submit">{t('workout.applyLength')}</button>
          </form>
          {error && (
            <p id="workout-length-error" role="alert" className="error">
              {error}
            </p>
          )}
        </section>
      )}

      <section className="card stack" aria-labelledby="workout-dose">
        <h3 id="workout-dose">{t('workout.doseTitle')}</h3>
        {doseLine}
        <p>{t('workout.rest')}</p>
        {sourceRule && (
          <p className="muted small">
            {t('workout.source')}{' '}
            <a href={sourceRule.source.url} target="_blank" rel="noopener noreferrer">
              {t('workout.sourceName')}
            </a>
          </p>
        )}
      </section>

      <section className="card stack" aria-labelledby="workout-exercises">
        <h3 id="workout-exercises">{t('workout.exercises')}</h3>
        <ol className="workout-list">
          {list.map((e) => (
            <li key={e.id}>
              <a href={exerciseHash(e.id)}>{e.name[lang]}</a>
              {e.sides && <span className="muted small">{t(`exercises.sides.${e.sides}`)}</span>}
              <Chips items={e.primary.map((m) => ({ text: t(`muscleGroups.${m}`) }))} />
              {easierOf(e)}
            </li>
          ))}
        </ol>
      </section>

      {stopNote}
      {done ? (
        <p className="ok">{t('plan.statusDone')}</p>
      ) : (
        <button
          type="button"
          className="cta"
          onClick={() => {
            const start = Date.now();
            setStartedAt(start);
            setNow(start);
            setStep({ index: 0, set: 1 });
            setMode('run');
          }}
        >
          {t('workout.start')}
        </button>
      )}
    </article>
  );
}
