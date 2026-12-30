import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  WORKOUT_TEMPLATES,
  chooseMeans,
  completeSession,
  doseFor,
  inEasyStart,
  intervalMinutes,
  intervalPhases,
  intervalsOf,
  setSessionLength,
  setsOf,
  startSets,
  type Exercise,
  type Id,
  type IntervalsData,
  type Lang,
  type WorkoutSuggestion,
} from '../../core/index.ts';
import { COACH_ACTIVITY, COACH_ID, meansOf } from '../../connectors/freeletics-coach/coach.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { IntervalPlan, IntervalRun } from '../components/IntervalRun.tsx';
import { FreeleticsSteps, FreshGroups, SwapExercise, WorkoutChoices } from '../components/SessionMeans.tsx';
import { LastTime, WorkoutRun, type RunStep } from '../components/WorkoutRun.tsx';
import { Chips } from '../components/ui/Chips.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { db } from '../db.ts';
import { exerciseHash, useExercises } from '../exerciseLibrary.ts';
import { readySound } from '../intervalClock.ts';
import { OWN_PLAN_HASH, dayTemplate } from '../ownPlan.ts';
import { sessionName } from '../sessionName.ts';
import { LENGTH_CHOICES } from '../workout.ts';
import { numbersText } from '../workoutNumbers.ts';
import { useWorkoutSuggestions } from '../workoutSuggestions.ts';

type Mode = 'overview' | 'run' | 'finished';

/**
 * The page of a planned session that is done with a built-in workout or with Freeletics (#155): which of the two, and
 * for Freeletics what to do. A built-in workout (issue #64) shows its exercises with muscle groups and easier variants, the dose from the sourced
 * `dose` rules, the length, and a simple guided run-through that logs the session at the end.
 */
export function Workout({ sessionId }: { sessionId: Id }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const session = useLiveQuery(async () => (await db.plannedSessions.get(sessionId)) ?? null, [sessionId]);
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<Mode>('overview');
  const [step, setStep] = useState<RunStep>({ index: 0, set: 1 });
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [ownLength, setOwnLength] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const profileId = session?.profileId;
  const own = useLiveQuery(async () => {
    if (!profileId) return undefined;
    const [profile, sets, planned, logs] = await Promise.all([
      db.profiles.get(profileId),
      db.workoutSets.where('profileId').equals(profileId).toArray(),
      db.plannedSessions.where('profileId').equals(profileId).toArray(),
      db.loggedActivities.where('profileId').equals(profileId).toArray(),
    ]);
    return { profile, sets, history: { planned, logs } };
  }, [profileId]);

  const loaded = session !== undefined && exercises !== undefined && (!session || own !== undefined);
  // Each view starts at its heading (useLiveQuery data is undefined on the first render).
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded, mode, step.index]);
  useEffect(() => {
    if (mode !== 'run') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  // The planned length, kept while a timed workout with its own length is tried out.
  const lengthBefore = useRef<number>(undefined);
  const finish = useCallback(() => setMode('finished'), []);
  const suggestions = useWorkoutSuggestions(session, exercises);
  const means = session ? meansOf(session) : undefined;
  const ownDay = session ? dayTemplate(session) : undefined;
  const template = ownDay ?? WORKOUT_TEMPLATES.find((w) => w.id === session?.workout?.templateId);
  const pageName = session && means ? sessionName(session, lang) : t('workout.title');
  useEffect(() => {
    document.title = t('app.pageTitle', { page: pageName });
  }, [pageName, t]);

  if (!loaded) return null;
  const back = (
    <p>
      <a href="#/">‹ {t('workout.back')}</a>
    </p>
  );
  const profile = own?.profile;
  if (!session || !own || !profile || !means || (means === 'workout' && !template)) {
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
  const exerciseIds = session.workout?.exerciseIds ?? [];
  const list = exerciseIds.flatMap((id) => byId.get(id) ?? []);
  const name = pageName;
  const done = session.status === 'done';
  // An own day may mix kinds of exercises, so each has its own dose; holds have none, and the person's note goes first.
  const dosed = ownDay && mode === 'run' ? list[step.index] : list[0];
  const ownNote = ownDay && session.planDay?.note;
  const doseOf = (e: Exercise | undefined) =>
    e && !ownNote && !(ownDay && e.hold) ? doseFor(e.category, knowledgeRules) : undefined;
  const dose = doseOf(dosed);
  // Beginners: one set is enough in the first two weeks (#230). An own plan stays as the person wrote it.
  const fewSets =
    !ownDay && !done && inEasyStart(profile, session, own.history, activityCatalogue)
      ? startSets(knowledgeRules)
      : undefined;
  const setsFrom = (d: typeof dose) => d?.sets && { ...d.sets, min: Math.min(d.sets.min, fewSets ?? d.sets.min) };
  const sets = setsFrom(dose);
  const workoutSets = own.sets;
  const reserve = dose?.repsInReserve;
  const sourceRule = knowledgeRules.find((r) => r.id === dose?.ruleIds[0]);
  const equipment = [...new Set(list.flatMap((e) => e.equipment))].filter((q) => q !== 'none');
  const easyRule = knowledgeRules.find((r) => r.part === 'start-sets');
  const easyNote = fewSets !== undefined && sets && easyRule && (
    <p>
      {t('workout.easyStart')}{' '}
      <a href={easyRule.source.url} target="_blank" rel="noopener noreferrer">
        {t('workout.easyStartSource')}
      </a>
    </p>
  );
  const doseLine = (
    <>
      {sets && <p>{t('workout.sets', { min: sets.min, max: sets.max })}</p>}
      {easyNote}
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

  const withNumbers = list.filter((e) => setsOf(workoutSets, session.id, e.id).length > 0);
  // Interrupted before: go on after the last set with a number.
  const lastWith = withNumbers.at(-1);
  const started = !!lastWith && !done;
  const resumeAt = ((): RunStep => {
    if (!lastWith) return { index: 0, set: 1 };
    const index = list.indexOf(lastWith);
    const set = setsOf(workoutSets, session.id, lastWith.id).at(-1)!.set;
    const max = setsFrom(doseOf(lastWith))?.max;
    if (max === undefined || set < max) return { index, set: set + 1 };
    return index < list.length - 1 ? { index: index + 1, set: 1 } : { index, set };
  })();

  const intervals = template && intervalsOf(template, knowledgeRules);
  const phases =
    intervals &&
    intervalPhases(
      intervals,
      list.map((e) => e.id),
    );
  const intervalRule = knowledgeRules.find((r) => r.id === template?.timed?.ruleId);

  if (mode === 'run' && phases) {
    return <IntervalRun name={name} phases={phases} byId={byId} heading={heading} onEnd={finish} />;
  }

  if (mode === 'run') {
    return (
      <WorkoutRun
        name={name}
        session={session}
        profile={profile}
        list={list}
        sets={workoutSets}
        setsFor={(e) => setsFrom(doseOf(e))}
        step={step}
        onStep={setStep}
        onEnd={finish}
        easyStart={easyNote}
        effort={reserve && t('workout.effort', { min: reserve.min, max: reserve.max })}
        ownNote={ownNote}
        elapsed={Math.floor((now - startedAt) / 60_000)}
        easierOf={easierOf}
        stopNote={stopNote}
        heading={heading}
      />
    );
  }

  if (mode === 'finished') {
    return (
      <section aria-labelledby="workout-title" className="stack workout">
        <h2 id="workout-title" ref={heading} tabIndex={-1}>
          {t('workout.finishedTitle')}
        </h2>
        <p>{t('workout.finishedText', { name })}</p>
        {withNumbers.length > 0 && (
          <section className="card stack" aria-labelledby="workout-numbers">
            <h3 id="workout-numbers">{t('workout.numbersTitle')}</h3>
            <ul className="workout-numbers">
              {withNumbers.map((e) => (
                <li key={e.id}>
                  <strong>{e.name[lang]}</strong>
                  <p>{numbersText(t, setsOf(workoutSets, session.id, e.id))}</p>
                  <LastTime sets={workoutSets} session={session} exercise={e} />
                </li>
              ))}
            </ul>
          </section>
        )}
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
          {!done && !phases && (
            <button type="button" className="ghost" onClick={() => setMode('run')}>
              {t('workout.backToSets')}
            </button>
          )}
          <a className="btn" href="#/">
            {t('workout.back')}
          </a>
        </div>
      </section>
    );
  }

  // Freeletics or a built-in workout: for bodyweight sessions, until they are done (#155).
  const editable = session.status === 'accepted';
  // A day of the own plan is what it is; the plan is where to change it.
  const choosable = editable && !ownDay && (means !== 'coach' || session.activityTypeId === COACH_ACTIVITY.bodyweight);
  // The clock decides how long a timed workout takes; anything else gets the planned length back.
  const fitLength = async (times?: IntervalsData) => {
    if (times) {
      if (!phases) lengthBefore.current = session.durationMin;
      await setSessionLength(db, session.id, intervalMinutes(times));
    } else if (phases && lengthBefore.current) {
      await setSessionLength(db, session.id, lengthBefore.current);
    }
  };
  const take = async (s: WorkoutSuggestion) => {
    const { template: tpl, built } = s;
    await chooseMeans(db, session.id, {
      activityTypeId: tpl.activityTypeId,
      workout: { templateId: tpl.id, exerciseIds: built.exerciseIds },
    });
    await fitLength(intervalsOf(tpl, knowledgeRules));
    setStatus(t('means.chosen', { name: tpl.name[lang] }));
  };
  const swap = async (from: Exercise, to: Exercise) => {
    await chooseMeans(db, session.id, {
      activityTypeId: session.activityTypeId,
      workout: { templateId: template!.id, exerciseIds: exerciseIds.map((x) => (x === from.id ? to.id : x)) },
    });
    setStatus(t('means.swapped', { from: from.name[lang], to: to.name[lang] }));
  };
  const chooser = choosable && (
    <section className="stack" aria-labelledby="means-title">
      <h3 id="means-title">{t('means.question')}</h3>
      {means === 'open' && <p>{t('means.openIntro')}</p>}
      <Segmented
        label={t('means.question')}
        options={[
          { value: 'coach', text: t('means.coach') },
          { value: 'workout', text: t('means.suggest') },
        ]}
        value={means}
        onChange={(v) => {
          if (v === means) return;
          if (v === 'workout') {
            if (suggestions?.[0]) void take(suggestions[0]);
            return;
          }
          void chooseMeans(db, session.id, { activityTypeId: COACH_ACTIVITY.bodyweight, coachId: COACH_ID })
            .then(() => fitLength())
            .then(() => setStatus(t('means.chosenCoach')));
        }}
      />
    </section>
  );
  const suggestion = suggestions?.find((s) => s.template.id === template?.id);
  const shortRule = template?.short && knowledgeRules.find((r) => r.id === 'time-efficient-three-movements');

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
          ...(template
            ? [
                t('workout.exerciseCount', { count: list.length }),
                equipment.length ? equipment.map((q) => t(`equipment.${q}`)).join(', ') : t('equipment.none'),
              ]
            : []),
        ].join(' · ')}
      </p>
      <p role="status" className="ok">
        {status}
      </p>
      {chooser}
      {means === 'open' && suggestions && (
        <WorkoutChoices suggestions={suggestions} exercises={exercises} onTake={(s) => void take(s)} />
      )}
      {means === 'coach' && <FreeleticsSteps minutes={session.durationMin} />}
      {template && (
        <div className="stack">
          {template.summary[lang] && <p className="plan-note">{template.summary[lang]}</p>}
          {ownDay && !done && (
            <p className="small">
              <a href={OWN_PLAN_HASH}>{t('ownPlan.edit')}</a>
            </p>
          )}
          {!done && suggestion && !phases && <FreshGroups groups={suggestion.fresh} />}
          {shortRule && (
            <p className="muted small">
              {shortRule.summary[lang]} {t('means.shortNote')}{' '}
              <a href={shortRule.source.url} target="_blank" rel="noopener noreferrer">
                {t('means.shortSource')}
              </a>
            </p>
          )}
          {choosable && suggestions && (
            <WorkoutChoices
              suggestions={suggestions}
              exercises={exercises}
              current={template.id}
              onTake={(s) => void take(s)}
            />
          )}
        </div>
      )}

      {!done && !phases && (
        <section className="card stack" aria-labelledby="workout-length">
          <h3 id="workout-length">{t('workout.length')}</h3>
          <Segmented
            label={t('workout.length')}
            options={LENGTH_CHOICES.map((c) => ({ value: c, text: t('today.minutes', { count: c }) }))}
            value={preset ?? 0}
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

      {phases && (
        <>
          <section className="card stack" aria-labelledby="workout-plan">
            <h3 id="workout-plan">{t('intervals.planTitle')}</h3>
            <p>{t('intervals.hardHow')}</p>
            <IntervalPlan phases={phases} byId={byId} />
            {intervalRule && (
              <p className="muted small">
                {intervalRule.summary[lang]}{' '}
                <a href={intervalRule.source.url} target="_blank" rel="noopener noreferrer">
                  {t('intervals.source')}
                </a>
              </p>
            )}
          </section>
          {stopNote}
        </>
      )}
      {template && !phases && (
        <>
          {!ownDay && (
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
          )}

          <section className="card stack" aria-labelledby="workout-exercises">
            <h3 id="workout-exercises">{t('workout.exercises')}</h3>
            {editable && !ownDay && <p className="muted small">{t('workout.turns')}</p>}
            <ol className="workout-list">
              {list.map((e) => (
                <li key={e.id}>
                  <a href={exerciseHash(e.id)}>{e.name[lang]}</a>
                  {e.sides && <span className="muted small">{t(`exercises.sides.${e.sides}`)}</span>}
                  <Chips items={e.primary.map((m) => ({ text: t(`muscleGroups.${m}`) }))} />
                  {done && setsOf(workoutSets, session.id, e.id).length > 0 && (
                    <p className="small">
                      {t('workout.managed', { numbers: numbersText(t, setsOf(workoutSets, session.id, e.id)) })}
                    </p>
                  )}
                  <LastTime sets={workoutSets} session={session} exercise={e} />
                  {easierOf(e)}
                  {editable && !ownDay && (
                    <SwapExercise
                      exercise={e}
                      exerciseIds={exerciseIds}
                      template={template}
                      exercises={exercises}
                      onSwap={(to) => void swap(e, to)}
                    />
                  )}
                </li>
              ))}
            </ol>
          </section>

          {stopNote}
        </>
      )}
      {done ? (
        <p className="ok">{t('plan.statusDone')}</p>
      ) : means === 'coach' || (ownDay && list.length === 0) ? (
        <button
          type="button"
          className="cta"
          onClick={async () => {
            await completeSession(db, session.id);
            location.hash = '#/';
          }}
        >
          {t('plan.done')}
        </button>
      ) : template ? (
        <button
          type="button"
          className="cta"
          onClick={() => {
            const start = Date.now();
            // Sound needs a tap; the clock of the rest may use it later.
            readySound();
            setStartedAt(start);
            setNow(start);
            setStep(resumeAt);
            setMode('run');
          }}
        >
          {t(started ? 'workout.resume' : 'workout.start')}
        </button>
      ) : null}
    </article>
  );
}
