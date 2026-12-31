import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  chooseMeans,
  completeSession,
  doseFor,
  inEasyStart,
  isForGoal,
  intervalMinutes,
  intervalPhases,
  runAt,
  runMinutes,
  runPhases,
  walkRunOf,
  workoutTemplate,
  gearOf,
  intervalsOf,
  minutePhases,
  roundsOf,
  saveRounds,
  workoutOf,
  setSessionLength,
  setsOf,
  startSets,
  stretchDose,
  type Exercise,
  type Id,
  type Lang,
  type MixHistory,
  type WorkoutSuggestion,
  type WorkoutTemplate,
} from '../../core/index.ts';
import { COACH_ACTIVITY, COACH_ID } from '../../connectors/freeletics-coach/coach.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { IntervalPlan, IntervalRun, RunPlan } from '../components/IntervalRun.tsx';
import { RoundList, RoundsRun } from '../components/RoundsRun.tsx';
import { FreeleticsSteps, FreshGroups, SwapExercise, WorkoutChoices } from '../components/SessionMeans.tsx';
import { LastTime, WorkoutRun, type RunStep } from '../components/WorkoutRun.tsx';
import { Chips } from '../components/ui/Chips.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { db } from '../db.ts';
import { exerciseHash, useExercises } from '../exerciseLibrary.ts';
import { localeOf } from '../format.ts';
import { readySound } from '../intervalClock.ts';
import { OWN_PLAN_HASH, dayTemplate } from '../ownPlan.ts';
import { sessionName } from '../sessionName.ts';
import { LENGTH_CHOICES, hasIdeas, sessionMeans } from '../workout.ts';
import { numbersText } from '../workoutNumbers.ts';
import { meHash } from '../mePages.ts';
import { useWorkoutSuggestions, type WorkoutOffers } from '../workoutSuggestions.ts';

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
  const offers = useWorkoutSuggestions(session, exercises);
  const suggestions = offers?.suggestions;
  // Counted here until the session ends, then kept with it.
  const [rounds, setRounds] = useState(0);
  const [turn, setTurn] = useState(1);
  const means = session ? sessionMeans(session) : undefined;
  const ownDay = session ? dayTemplate(session) : undefined;
  const template = ownDay ?? workoutTemplate(session?.workout?.templateId);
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
  const stretch = template?.stretches && stretchDose(template.stretches.ruleId, knowledgeRules);
  const held = new Set(template?.stretches?.holds);
  // A stretch is held, so its number is seconds.
  const list = exerciseIds
    .flatMap((id) => byId.get(id) ?? [])
    .map((e) => (held.has(e.id) ? { ...e, hold: true as const } : e));
  const name = pageName;
  const done = session.status === 'done';
  // An own day may mix kinds of exercises, so each has its own dose; holds have none, and the person's note goes first.
  const dosed = ownDay && mode === 'run' ? list[step.index] : list[0];
  const ownNote = ownDay && session.planDay?.note;
  const doseOf = (e: Exercise | undefined) =>
    e && !stretch && !ownNote && !(ownDay && e.hold) ? doseFor(e.category, knowledgeRules) : undefined;
  const dose = doseOf(dosed);
  // Beginners: one set is enough in the first two weeks (#230). An own plan stays as the person wrote it.
  const fewSets =
    !ownDay && !done && inEasyStart(profile, session, own.history, activityCatalogue)
      ? startSets(knowledgeRules)
      : undefined;
  const setsFrom = (d: typeof dose) => d?.sets && { ...d.sets, min: Math.min(d.sets.min, fewSets ?? d.sets.min) };
  const setsFor = (e: Exercise) =>
    stretch ? (held.has(e.id) ? { max: stretch.sets.min, ...stretch.sets } : undefined) : setsFrom(doseOf(e));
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
  const holdText = stretch && t('workout.holds', { ...stretch.holdSeconds });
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
    const max = setsFor(lastWith)?.max;
    if (max === undefined || set < max) return { index, set: set + 1 };
    return index < list.length - 1 ? { index: index + 1, set: 1 } : { index, set };
  })();

  const intervals = template && intervalsOf(template, knowledgeRules);
  const inRounds = template && roundsOf(template, knowledgeRules);
  // Exercises the library no longer has are left out together with their repetitions.
  const reps = inRounds
    ? list.map((e) => {
        const i = exerciseIds.indexOf(e.id);
        return session.workout?.reps?.[i] ?? inRounds.reps[0]![i] ?? 1;
      })
    : [];
  const ids = list.map((e) => e.id);
  // A run of a plan (#354).
  const runs = template && walkRunOf(template, knowledgeRules);
  const run = runs && (session.workout?.run ?? { week: 1, turn: 1 });
  const phases = runs
    ? runPhases(runs, runAt(runs, run!))
    : intervals
      ? intervalPhases(intervals, ids)
      : inRounds?.clock === 'minute'
        ? minutePhases(ids, reps, session.durationMin)
        : undefined;
  const againstClock = !!intervals || !!inRounds || !!runs;
  const clockRule = knowledgeRules.find(
    (r) => r.id === (template?.timed ?? template?.rounds ?? template?.walkRun)?.ruleId,
  );

  if (mode === 'run' && inRounds?.clock === 'free') {
    return (
      <RoundsRun
        name={name}
        minutes={session.durationMin}
        list={list}
        reps={reps}
        rounds={rounds}
        onRounds={setRounds}
        heading={heading}
        onEnd={finish}
      />
    );
  }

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
        setsFor={setsFor}
        step={step}
        onStep={setStep}
        onEnd={finish}
        easyStart={easyNote}
        effort={stretch ? holdText : reserve && t('workout.effort', { min: reserve.min, max: reserve.max })}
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
        {rounds > 0 && <p className="round-count">{t('rounds.count', { count: rounds })}</p>}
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
                if (inRounds?.clock === 'free') await saveRounds(db, session.id, rounds);
                await completeSession(db, session.id);
                location.hash = '#/';
              }}
            >
              {t('workout.log')}
            </button>
          )}
          {!done && !againstClock && (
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
  const choosable =
    editable &&
    !ownDay &&
    !runs &&
    means !== 'free' &&
    (means !== 'coach' || session.activityTypeId === COACH_ACTIVITY.bodyweight);
  // The clock decides how long a timed workout takes, a workout in rounds has its usual length unless the planned one
  // fits; anything else gets the planned length back.
  const fitLength = async (tpl?: WorkoutTemplate) => {
    const times = tpl && intervalsOf(tpl, knowledgeRules);
    const numbers = tpl && roundsOf(tpl, knowledgeRules);
    const planned = againstClock ? (lengthBefore.current ?? session.durationMin) : session.durationMin;
    lengthBefore.current = planned;
    const fits = numbers && planned >= Math.min(...numbers.lengths) && planned <= Math.max(...numbers.lengths);
    const min = times ? intervalMinutes(times) : numbers && !fits ? numbers.usual : planned;
    if (min !== session.durationMin) await setSessionLength(db, session.id, min);
  };
  const take = async (s: WorkoutSuggestion) => {
    const { template: tpl, built } = s;
    // A yoga session stays one, whatever its exercises; so does a gym session that had none so far.
    const stays =
      hasIdeas(session.activityTypeId) && (means === 'free' || session.activityTypeId !== 'weight-training');
    const activityTypeId = stays ? session.activityTypeId : tpl.activityTypeId;
    await chooseMeans(db, session.id, { activityTypeId, workout: workoutOf(built) });
    await fitLength(tpl);
    setStatus(t('means.chosen', { name: tpl.name[lang] }));
  };
  /** Today a run from the week before; the plan stays where it is. */
  const easierRun = async () => {
    const easier = { week: run!.week - 1, turn: run!.turn };
    await chooseMeans(db, session.id, {
      activityTypeId: session.activityTypeId,
      workout: { ...session.workout!, run: easier },
    });
    await setSessionLength(db, session.id, runMinutes(runs!, runAt(runs!, easier)));
    setStatus(t('intervals.easierSet', { week: easier.week }));
  };
  const mixAgain = async (bare?: boolean) => {
    if (!offers || !template) return;
    await chooseMeans(db, session.id, {
      activityTypeId: session.activityTypeId,
      workout: {
        ...workoutOf(offers.mix(template, exerciseIds, turn, bare)),
        ...(session.workout?.swapped ? { swapped: session.workout.swapped } : {}),
      },
    });
    setTurn(turn + 1);
    setStatus(t('means.mixed'));
  };
  const swap = async (from: Exercise, to: Exercise) => {
    await chooseMeans(db, session.id, {
      activityTypeId: session.activityTypeId,
      workout: {
        templateId: template!.id,
        exerciseIds: exerciseIds.map((x) => (x === from.id ? to.id : x)),
        // What was swapped twice in a row comes last from then on; choosing it again takes that back (#357).
        swapped: [...(session.workout?.swapped ?? []).filter((x) => x !== to.id), from.id],
      },
    });
    setStatus(t('means.swapped', { from: from.name[lang], to: to.name[lang] }));
  };
  /** Yoga, Pilates and kettlebell sessions with exercises from Weekbeat can go back to being the person's own. */
  const ownContent = choosable && hasIdeas(session.activityTypeId) && session.activityTypeId !== 'weight-training';
  const chooser = ownContent ? (
    <p>
      <button
        type="button"
        className="ghost"
        onClick={() =>
          void chooseMeans(db, session.id, { activityTypeId: session.activityTypeId }).then(() =>
            setStatus(t('means.chosenOwn')),
          )
        }
      >
        {t('means.own')}
      </button>
    </p>
  ) : (
    choosable && (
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
    )
  );
  const suggestion = suggestions?.find((s) => s.template.id === template?.id);
  const shortRule = template?.short && knowledgeRules.find((r) => r.id === 'time-efficient-three-movements');

  const why = editable && !ownDay && !runs && template && offers && (
    <WhyMix
      history={offers.history(template)}
      list={list}
      exercises={exercises}
      clock={againstClock}
      small={!!inRounds && reps[0] === inRounds.reps[0]?.[0] && inRounds.reps.length > 1}
    />
  );

  const lengths = inRounds?.lengths ?? LENGTH_CHOICES;
  const preset = lengths.find((c) => c === session.durationMin);
  return (
    <article aria-labelledby="workout-title" className="stack workout">
      {back}
      <h2 id="workout-title" ref={heading} tabIndex={-1}>
        {name}
      </h2>
      <p className="muted">
        {[
          t('today.minutes', { count: session.durationMin }),
          ...(template && !runs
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
      {means === 'free' && editable && <p>{t('means.freeIntro')}</p>}
      {(means === 'open' || (means === 'free' && editable)) && suggestions && (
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
          {!done && suggestion && !againstClock && <FreshGroups groups={suggestion.fresh} />}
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

      {!done && !intervals && !runs && (
        <section className="card stack" aria-labelledby="workout-length">
          <h3 id="workout-length">{t('workout.length')}</h3>
          <Segmented
            label={t('workout.length')}
            options={lengths.map((c) => ({ value: c, text: t('today.minutes', { count: c }) }))}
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

      {againstClock && (
        <>
          <section className="card stack" aria-labelledby="workout-plan">
            <h3 id="workout-plan">{t(phases ? 'intervals.planTitle' : 'rounds.one')}</h3>
            <p>
              {t(
                runs
                  ? 'intervals.outside'
                  : !inRounds
                    ? 'intervals.hardHow'
                    : phases
                      ? 'rounds.minuteHow'
                      : 'rounds.how',
              )}
            </p>
            {runs ? (
              <RunPlan data={runs} run={runAt(runs, run!)} />
            ) : inRounds ? (
              <RoundList list={list} reps={reps} />
            ) : (
              phases && <IntervalPlan phases={phases} byId={byId} />
            )}
            {editable && runs && run!.week > 1 && (
              <button type="button" className="ghost" onClick={() => void easierRun()}>
                {t('intervals.easierWeek', { week: run!.week - 1 })}
              </button>
            )}
            {done && session.workout?.rounds !== undefined && (
              <p className="round-count">{t('rounds.count', { count: session.workout.rounds })}</p>
            )}
            {why}
            {inRounds && !done && <p>{t('rounds.warmUp')}</p>}
            {editable && !runs && offers && (
              <MixAgain
                onMix={() => void mixAgain()}
                onBare={gearOf(ids, exercises).length > 0 ? () => void mixAgain(true) : undefined}
              />
            )}
            {editable && inRounds && offers?.asksGear && (
              <p className="small">
                <a href={meHash('gear')}>{t('means.askGear')}</a>
              </p>
            )}
            {clockRule && (
              <p className="muted small">
                {clockRule.summary[lang]}{' '}
                {inRounds?.clock === 'free' && gearOf(ids, exercises).length > 0 && `${t('means.gearNote')} `}
                <a href={clockRule.source.url} target="_blank" rel="noopener noreferrer">
                  {t('intervals.source')}
                </a>
              </p>
            )}
          </section>
          {stopNote}
        </>
      )}
      {template && !againstClock && (
        <>
          {!ownDay && (
            <section className="card stack" aria-labelledby="workout-dose">
              <h3 id="workout-dose">{t('workout.doseTitle')}</h3>
              {stretch ? (
                <>
                  <p>{t('workout.stretchSets', { ...stretch.sets })}</p>
                  <p>{holdText}</p>
                  <p>{t('workout.stretchMoves')}</p>
                  <p className="muted small">
                    {t('workout.source')}{' '}
                    <a href={stretch.source.url} target="_blank" rel="noopener noreferrer">
                      {t('workout.stretchSource')}
                    </a>
                  </p>
                </>
              ) : (
                <>
                  {doseLine}
                  <p>{t('workout.rest')}</p>
                </>
              )}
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
            {offers && !ownDay && !stretch && <ForGoal list={list} offers={offers} open={editable} />}
            {why}
            <ol className="workout-list">
              {list.map((e) => (
                <li key={e.id}>
                  <a href={exerciseHash(e.id)}>{e.name[lang]}</a>
                  {e.sides && <span className="muted small">{t(`exercises.sides.${e.sides}`)}</span>}
                  <Chips
                    items={[
                      ...(offers && !ownDay && !stretch && isForGoal(e, offers.goal)
                        ? [{ text: t('means.forGoal') }]
                        : []),
                      ...e.primary.map((m) => ({ text: t(`muscleGroups.${m}`) })),
                    ]}
                  />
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
            {editable && !ownDay && offers && <MixAgain onMix={() => void mixAgain()} />}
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

/** What in this mix comes from the person's own history (#357), said only where it is true of this workout. */
function WhyMix({
  history: { tired = new Set(), putOff = new Set(), small },
  list,
  exercises,
  clock,
  small: smallNow,
}: {
  history: MixHistory;
  list: readonly Exercise[];
  exercises: readonly Exercise[];
  clock: boolean;
  small: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const names = new Intl.ListFormat(localeOf(lang), { type: 'conjunction' });
  const left = exercises.filter((e) => putOff.has(e.id) && !list.includes(e));
  const lines = [
    clock && tired.size > 0 && !list.some((e) => e.primary.some((g) => tired.has(g)))
      ? t('means.why.tired', { list: names.format([...tired].map((g) => t(`muscleGroups.${g}`))) })
      : '',
    small && smallNow ? t('means.why.small') : '',
    left.length > 0 ? t('means.why.putOff', { list: names.format(left.map((e) => e.name[lang])) }) : '',
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <div className="mix-why">
      {lines.map((line, i) => (
        <p key={line}>
          {i === 0 && <strong>{t('means.why.title')} </strong>}
          {line}
        </p>
      ))}
    </div>
  );
}

/** What of a workout is for the goal in front, and what its open step would need (#372). */
function ForGoal({ list, offers, open }: { list: readonly Exercise[]; offers: WorkoutOffers; open: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const count = list.filter((e) => isForGoal(e, offers.goal)).length;
  const needs = open ? offers.stepNeeds : undefined;
  return (
    <>
      {count > 0 && <p>{t('means.goalCount', { count, total: list.length })}</p>}
      {needs && (
        <p className="small">
          {t('means.stepNeeds', {
            name: needs.step.name[lang],
            list: needs.gear.map((q) => t(`equipment.${q}`)).join(', '),
          })}{' '}
          <a href={meHash('gear')}>{t('gear.link')}</a>
        </p>
      )}
    </>
  );
}

/** The same kind of workout with other exercises (#349), as often as the person likes. */
function MixAgain({ onMix, onBare }: { onMix: () => void; onBare?: (() => void) | undefined }) {
  const { t } = useTranslation();
  return (
    <div className="actions">
      <button type="button" onClick={onMix}>
        {t('means.mix')}
      </button>
      {onBare && (
        <button type="button" className="ghost" onClick={onBare}>
          {t('means.mixBare')}
        </button>
      )}
    </div>
  );
}
