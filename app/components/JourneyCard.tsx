import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  JOURNEY_AREAS,
  ValidationError,
  activeEnrollment,
  addMicroSet,
  focusRun,
  getHousehold,
  inPool,
  isPaused,
  pathById,
  plugInJourney,
  journeyChallenges,
  journeyMilestones,
  journeyProgress,
  lastAmount,
  removePracticeSet,
  setStepKnown,
  stepNow,
  rhythmPathOf,
  startJourney,
  type Id,
  type JourneyStepProgress,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { easierStep } from '../easierStep.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { localDateTime } from '../format.ts';
import { addLabel, nowGoal, testAmount, todayText } from '../journeyText.ts';
import { isPlain } from '../plain.ts';
import { amountOf } from '../quickSet.ts';
import { challengeOpen } from '../challengeText.ts';
import { JourneyChallenge } from './JourneyChallenge.tsx';
import { JourneyFinds } from './JourneyFinds.tsx';
import { JourneyFork } from './JourneyFork.tsx';
import { JourneyPairs } from './JourneyPairs.tsx';
import { StepPicture } from './StepPicture.tsx';
import { PoolNote, PoolWeek } from './PoolWeek.tsx';
import { JourneyWeek } from './JourneyWeek.tsx';
import { mixHash } from '../journeySongs.ts';
import { useStepPictures } from '../stepPictures.ts';
import { FIRST_JOURNEY, poolJourney, suggestJourneys, surpriseJourney } from '../surpriseJourney.ts';
import { playStepSound, soundOf } from '../trackSound.ts';
import { usePathWorld } from '../practiceData.ts';
import { loadJourneyData } from '../journeyData.ts';
import { useDateText } from '../useDateText.ts';

/** Areas that have a journey, in a fixed order. */
const areas = JOURNEY_AREAS.filter((area) => journeys.some((j) => j.area === area));

/**
 * Journeys (#139): a map of skills that unlock one after the other. A step opens the next one when the person beats
 * their own test or has practised it on a few days; unlocked skills stay free to practise. No norm, no deadline.
 */
export function JourneyCard({
  profile,
  today,
  startWith,
}: {
  profile: Profile;
  today: string;
  /** The skill shown first. */
  startWith?: Id;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const resultId = useId();
  const [chosen, setChosen] = useState(startWith);
  const [picked, setPicked] = useState<Id>();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState('');
  const [amount, setAmount] = useState<string>();
  const [message, setMessage] = useState('');
  const plain = isPlain(profile);
  const [error, setError] = useState('');
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
  // After taking a direction, go to the step it opened, once the map shows it.
  const map = useRef<HTMLOListElement>(null);
  const taken = useRef<Id>(undefined);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!taken.current || !data?.runs.some((r) => r.branchId === taken.current)) return;
    taken.current = undefined;
    map.current?.querySelector<HTMLElement>('.now .journey-node, li:last-child .journey-node')?.focus();
  });
  // The choice stands above the map: go there, so a tap far up in the list shows what it did.
  useEffect(() => {
    if (chosen) title.current?.focus();
  }, [chosen]);
  const focus = data && focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const journey =
    journeys.find((j) => j.id === (chosen ?? focus?.journey.id)) ?? journeys.find((j) => j.id === FIRST_JOURNEY)!;
  const gear = useLiveQuery(async () => (await getHousehold(db))?.gear, []);
  const pictures = useStepPictures(profile.id, journey.id);
  const world = usePathWorld(profile);
  if (!data || !world) return null;
  const walking = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind);
  const brings = pathById(rhythmPathOf(journey, profile.hobbies) ?? '');

  const run = data.runs.find((r) => r.journeyId === journey.id);
  // Before the start the map shows where it would begin.
  const progress = journeyProgress({
    journey,
    run: run ?? { id: '', profileId: profile.id, journeyId: journey.id, startedOn: today },
    sets: data.sets,
    blocks: data.blocks,
    sessions: data.sessions,
    exercises: exerciseLibrary,
  });
  const index = Math.max(
    0,
    picked ? progress.steps.findIndex((s) => s.step.id === picked) : (progress.current ?? progress.steps.length - 1),
  );
  const sp = progress.steps[index]!;
  // Each direction after a fork has a phrase of its own.
  const voice = soundOf(journey, progress.branch, index);
  const exerciseOf = (s: JourneyStepProgress) => exerciseLibrary.find((e) => e.id === s.step.exerciseId)!;
  const exercise = exerciseOf(sp);
  const paused = isPaused(profile, today);
  const easier = run && !paused && sp === stepNow(progress) ? easierStep(progress, data.sets) : undefined;
  const milestones = (sets = data.sets) =>
    run && journeyMilestones({ journey, run, sets, sessions: data.sessions, exercises: exerciseLibrary });
  const finds = milestones();
  const challenges = (sets = data.sets) =>
    run &&
    journeyChallenges({
      journey,
      run,
      progress,
      sets,
      sessions: data.sessions,
      exercises: exerciseLibrary,
      today,
      restDays: profile.restDays,
    });
  const challenge = challenges();
  // Repetitions or seconds of a set are asked for where the journey collects them or the step opens with more.
  const collects =
    journey.finds.unit === (exercise.hold ? 'seconds' : 'reps') || (sp.state === 'now' && sp.step.goal.kind === 'beat');
  const entered = amount ?? String(lastAmount(data.sets, profile.id, exercise) ?? '');
  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));

  const clear = () => {
    setTesting(false);
    setResult('');
    setAmount(undefined);
    setMessage('');
    setError('');
  };
  const pick = (id: Id | undefined) => {
    clear();
    setPicked(id);
  };
  const save = async (fn: () => Promise<unknown>, done = '') => {
    setError('');
    setMessage('');
    try {
      await fn();
      setMessage(done);
      return true;
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
      return false;
    }
  };
  /** Says so when a set or test finishes the big challenge or brings up something hidden. */
  const withFind = (text: string, value: number | undefined) => {
    const at = localDateTime(new Date());
    const set = { id: '', profileId: profile.id, exerciseId: exercise.id, at, source: 'tap' };
    const sets = [...data.sets, { ...set, ...amountOf(exercise, value) }];
    const open = challenge && challengeOpen(profile, today, challenge);
    if (open && challenges(sets)!.done.length > challenge.done.length) {
      return `${text} ${t('journey.challenge.new')}`;
    }
    const after = milestones(sets);
    return after && finds && after.found.length > finds.found.length ? `${text} ${t('journey.finds.new')}` : text;
  };
  /** More than the own number of an earlier day opens the next step. */
  const beaten = (value: number | undefined) =>
    sp.state === 'now' &&
    sp.toBeat !== undefined &&
    value !== undefined &&
    value > sp.toBeat.value &&
    today > sp.toBeat.on;
  const addSet = async () => {
    const value = collects && entered !== '' ? Number(entered) : undefined;
    if (value !== undefined && (!Number.isInteger(value) || value < 1)) {
      setError(t(exercise.hold ? 'errors.seconds' : 'errors.reps'));
      return;
    }
    const beats = beaten(value);
    const saved = t(inPool(exercise) ? 'journey.pool.saved' : 'journey.setSaved');
    const ok = await save(
      () =>
        addMicroSet(db, {
          profileId: profile.id,
          exerciseId: exercise.id,
          at: localDateTime(new Date()),
          ...amountOf(exercise, value),
          source: 'tap',
        }),
      withFind(beats ? t('journey.unlocked', { sound: sp.step.sound[lang] }) : saved, value),
    );
    if (!ok || !beats) return;
    // The tap plays what it unlocked, and the message stays in view.
    playStepSound(voice, index);
    setPicked(sp.step.id);
  };
  const saveTest = async () => {
    const value = Number(result);
    if (!Number.isInteger(value) || value < 1) {
      setError(t(exercise.hold ? 'errors.seconds' : 'errors.reps'));
      return;
    }
    const beats = beaten(value);
    const ok = await save(
      () =>
        addMicroSet(db, {
          profileId: profile.id,
          exerciseId: exercise.id,
          at: localDateTime(new Date()),
          ...amountOf(exercise, value),
          test: true,
          source: 'tap',
        }),
      withFind(beats ? t('journey.unlocked', { sound: sp.step.sound[lang] }) : t('journey.testSaved'), value),
    );
    if (!ok) return;
    // The tap on "save" plays what it unlocked.
    if (beats) playStepSound(voice, index);
    setTesting(false);
    setResult('');
    // Stay on this step, so the message and its sound are in view.
    setPicked(sp.step.id);
  };

  const fork = journey.fork && (
    <JourneyFork
      key={journey.id}
      profile={profile}
      today={today}
      journey={journey}
      run={run}
      progress={progress}
      onTaken={(id, text) => {
        pick(undefined);
        taken.current = id;
        setMessage(text);
      }}
    />
  );

  const choose = (id: Id) => {
    setChosen(id);
    pick(undefined);
  };
  const few = (
    <>
      <p className="journey-area" id={`${resultId}-few`}>
        {t('journey.fits')}
      </p>
      <div className="journey-few" role="group" aria-labelledby={`${resultId}-choose ${resultId}-few`}>
        {suggestJourneys(journeys, data.runs, gear ?? [], profile.hobbies).map((j) => (
          <button
            key={j.id}
            type="button"
            className="ghost"
            aria-pressed={j.id === chosen}
            onClick={() => choose(j.id)}
          >
            <strong>{j.name[lang]}</strong> <span className="small">{j.summary[lang]}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="ghost"
        onClick={() => {
          const j = surpriseJourney(journeys, data.runs, gear ?? [], chosen ?? focus?.journey.id ?? '');
          if (j) choose(j.id);
        }}
      >
        {t('journey.surprise')}
      </button>
    </>
  );
  const all = areas.map((area) => (
    <div key={area}>
      <p className="journey-area" id={`${resultId}-${area}`}>
        {t(`journey.area.${area}`)}
      </p>
      <div className="journey-picks" role="group" aria-labelledby={`${resultId}-choose ${resultId}-${area}`}>
        {journeys
          .filter((j) => j.area === area)
          .map((j) => (
            <button
              key={j.id}
              type="button"
              className="ghost"
              aria-pressed={j.id === (chosen ?? focus?.journey.id)}
              onClick={() => choose(j.id)}
            >
              {j.name[lang]}
            </button>
          ))}
      </div>
    </div>
  ));

  return (
    <section className="card journey" aria-labelledby="journey-title">
      <h3 id="journey-title">{t('journey.title')}</h3>
      <p className="muted">{t('journey.intro')}</p>
      {!focus && <p className="muted">{t('journey.inWeek')}</p>}
      <span id={`${resultId}-choose`} hidden>
        {t('journey.choose')}
      </span>
      {focus ? (
        <details className="journey-choose">
          <summary>{t('journey.chooseOther')}</summary>
          {few}
          {all}
        </details>
      ) : (
        <>
          {few}
          <details className="journey-choose">
            <summary>{t('journey.all', { count: journeys.length })}</summary>
            {all}
          </details>
        </>
      )}
      {/* Nothing is picked for the person: the map comes with their choice. */}
      {(focus || chosen) && (
        <>
          <h4 ref={title} tabIndex={-1}>
            {journey.name[lang]}
          </h4>
          <p>{journey.summary[lang]}</p>
          {poolJourney(journey) && <PoolNote journey={journey} />}

          <ol className="journey-map" ref={map}>
            {progress.steps.map((s, i) => (
              <li key={s.step.id} className={s.state}>
                {i > 0 && (
                  <svg className="journey-line" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                    <path d={i % 2 ? 'M11 0C11 24 89 16 89 40' : 'M89 0C89 24 11 16 11 40'} />
                  </svg>
                )}
                <button
                  type="button"
                  className="journey-node"
                  aria-pressed={i === index}
                  aria-current={s.state === 'now' && run ? 'step' : undefined}
                  onClick={() => pick(s.step.id)}
                >
                  <span className="journey-dot" aria-hidden="true">
                    {s.state === 'done' ? '♪' : i + 1}
                  </span>
                  <span className="journey-label">
                    <strong>{exerciseOf(s).name[lang]}</strong>
                    <span className="muted small">
                      {run || s.state === 'next' ? t(`journey.state.${s.state}`) : t('journey.state.first')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {journey.fork && !progress.branch && (
              <li className={progress.atFork ? 'fork now' : 'fork'}>
                <svg className="journey-line" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                  <path
                    d={
                      progress.steps.length % 2
                        ? 'M11 0C11 24 15 16 15 40M11 0C11 24 85 16 85 40'
                        : 'M89 0C89 24 15 16 15 40M89 0C89 24 85 16 85 40'
                    }
                  />
                </svg>
                <p className="fork-dots">
                  <span className="journey-dot" aria-hidden="true">
                    ?
                  </span>
                  <span>{t('journey.fork.hidden')}</span>
                  <span className="journey-dot" aria-hidden="true">
                    ?
                  </span>
                </p>
              </li>
            )}
          </ol>
          {progress.atFork && fork}

          <div className="subcard">
            <div aria-live="polite">
              <h4>{exercise.name[lang]}</h4>
              <p>
                {run
                  ? nowGoal(t, dateText, progress, sp, exercise)
                  : t(inPool(exercise) ? 'journey.pool.notStarted' : 'journey.notStarted')}
              </p>
            </div>
            {sp.best && !(progress.mark && index === progress.skillAt) && (
              <p className="muted">{t('journey.best', { result: testAmount(t, exercise, sp.best) })}</p>
            )}
            {easier?.why === 'stuck' && (
              <p>
                {t(`daySnack.stuck.${easier.kind}`)}{' '}
                <a href={exerciseHash(easier.exercise.id)}>{easier.exercise.name[lang]}</a>
              </p>
            )}
            <ol className="steps">
              {exercise.steps[lang].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <p>
              <a href={exerciseHash(exercise.id)}>{t('journey.details')}</a>
            </p>
            {run && sp.state !== 'next' && !paused && (
              <>
                {testing ? (
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveTest();
                    }}
                  >
                    <label htmlFor={resultId}>{t(exercise.hold ? 'journey.heldSeconds' : 'journey.cleanReps')}</label>
                    <input
                      id={resultId}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={result}
                      onChange={(e) => setResult(e.target.value)}
                    />
                    <p className="muted small">
                      {t('journey.testHint')}
                      {exercise.sides === 'each' && ` ${t('journey.weakerSide')}`}
                    </p>
                    <div className="actions">
                      <button type="submit">{t('journey.saveTest')}</button>
                      <button type="button" className="ghost" onClick={clear}>
                        {t('common.cancel')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="actions add-set">
                    {collects && (
                      <label>
                        {t(exercise.hold ? 'journey.setSeconds' : 'journey.setReps')}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={entered}
                          onChange={(e) => setAmount(e.target.value)}
                        />
                      </label>
                    )}
                    {!(inPool(exercise) && setsToday.length > 0) && (
                      <button type="button" onClick={() => void addSet()}>
                        {addLabel(t, sp, exercise)}
                      </button>
                    )}
                    {sp.step.goal.kind === 'beat' && (
                      <button type="button" className="ghost" onClick={() => setTesting(true)}>
                        {t('journey.test')}
                      </button>
                    )}
                  </div>
                )}
                {setsToday.length > 0 && (
                  <p className="muted">
                    {todayText(t, exercise, setsToday.length)}{' '}
                    <button
                      type="button"
                      className="link"
                      onClick={() => void save(() => removePracticeSet(db, setsToday.at(-1)!.id))}
                    >
                      {t('practice.undo')}
                    </button>
                  </p>
                )}
              </>
            )}
            <p role="status" className="ok">
              {message}
            </p>
            <p role="alert" className="error">
              {error}
            </p>
            {run && sp.state !== 'next' && pictures && (
              <details className="journey-choose">
                <summary>{t('finale.pictureTitle')}</summary>
                <p className="muted">{t('finale.pictureHint')}</p>
                <StepPicture
                  key={sp.step.id}
                  profileId={profile.id}
                  journeyId={journey.id}
                  stepId={sp.step.id}
                  name={exercise.name[lang]}
                  picture={pictures.get(sp.step.id)}
                />
              </details>
            )}
            {run && !paused && inPool(exercise) && <PoolWeek profile={profile} today={today} />}
            {run && sp.state !== 'next' && !paused && !inPool(exercise) && (
              <JourneyWeek
                key={exercise.id}
                profile={profile}
                today={today}
                exercise={exercise}
                journeyId={journey.id}
                blocks={data.blocks}
              />
            )}
            {!run && !paused && !walking && brings && (
              <p className="muted">{t('journey.withRhythm', { name: brings.name[lang] })}</p>
            )}
            {run?.resting && !paused && <p className="muted">{t('journey.resting')}</p>}
            {run && paused && <p className="muted">{t('journey.paused')}</p>}
            <div className="actions">
              {run?.resting && !paused && (
                <button type="button" onClick={() => void save(() => plugInJourney(db, profile.id, journey.id, today))}>
                  {t('journey.goOn', { name: journey.name[lang] })}
                </button>
              )}
              {!run && !paused && (
                <button
                  type="button"
                  onClick={() =>
                    void save(() =>
                      startJourney(db, profile.id, journey.id, today, rhythmPathOf(journey, profile.hobbies)),
                    )
                  }
                >
                  {t('journey.start', { name: journey.name[lang] })}
                </button>
              )}
              {run && sp.state === 'now' && !testing && (
                <button
                  type="button"
                  className="ghost"
                  onClick={async () => {
                    if (await save(() => setStepKnown(db, run.id, sp.step.id, true))) setPicked(undefined);
                  }}
                >
                  {t('journey.markKnown')}
                </button>
              )}
              {run && sp.known && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => void save(() => setStepKnown(db, run.id, sp.step.id, false))}
                >
                  {t('journey.unmarkKnown')}
                </button>
              )}
              {!plain && (
                <button type="button" className="ghost" onClick={() => playStepSound(voice, index)}>
                  {t('journey.listen', { sound: sp.step.sound[lang] })}
                </button>
              )}
            </div>
          </div>
          {!progress.atFork && fork}
          {!plain && challenge && (
            <JourneyChallenge profile={profile} today={today} journey={journey} challenges={challenge} />
          )}
          {!plain && finds && <JourneyFinds journey={journey} milestones={finds} onChoose={choose} />}
          {run && <JourneyPairs profile={profile} today={today} journey={journey} />}
          {run && progress.finished && (
            <>
              <p className="ok">{t('journey.finished')}</p>
              {!plain && (
                <div className="actions">
                  <a className="btn" href={mixHash(run.id)}>
                    {t('finale.open')}
                  </a>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
