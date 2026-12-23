import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  JOURNEY_AREAS,
  ValidationError,
  addMicroSet,
  isPaused,
  journeyProgress,
  removePracticeSet,
  setStepKnown,
  startJourney,
  type Id,
  type JourneyStepProgress,
  type Lang,
  type Profile,
  type SkillTest,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { localDateTime } from '../format.ts';
import { JourneyWeek } from './JourneyWeek.tsx';
import { playStepSound } from '../trackSound.ts';
import { useDateText } from '../useDateText.ts';

/** Areas that have a journey, in a fixed order. */
const areas = JOURNEY_AREAS.filter((area) => journeys.some((j) => j.area === area));

/**
 * Journeys (#139): a map of skills that unlock one after the other. A step opens the next one when the person beats
 * their own test or has practised it on a few days; unlocked skills stay free to practise. No norm, no deadline.
 */
export function JourneyCard({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const resultId = useId();
  const [chosen, setChosen] = useState<Id>();
  const [picked, setPicked] = useState<Id>();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const data = useLiveQuery(async () => {
    const [runs, sets, blocks] = await Promise.all([
      db.journeyRuns.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { runs, sets, blocks };
  }, [profile.id]);
  if (!data) return null;

  const newest = [...data.runs].sort((a, b) => b.startedOn.localeCompare(a.startedOn))[0];
  const journey = journeys.find((j) => j.id === (chosen ?? newest?.journeyId)) ?? journeys[0]!;
  const run = data.runs.find((r) => r.journeyId === journey.id);
  // Before the start the map shows where it would begin.
  const progress = journeyProgress({
    journey,
    run: run ?? { id: '', profileId: profile.id, journeyId: journey.id, startedOn: today },
    sets: data.sets,
    blocks: data.blocks,
    exercises: exerciseLibrary,
  });
  const index = Math.max(
    0,
    picked ? journey.steps.findIndex((s) => s.id === picked) : (progress.current ?? journey.steps.length - 1),
  );
  const sp = progress.steps[index]!;
  const exerciseOf = (s: JourneyStepProgress) => exerciseLibrary.find((e) => e.id === s.step.exerciseId)!;
  const exercise = exerciseOf(sp);
  const paused = isPaused(profile, today);
  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));

  const clear = () => {
    setTesting(false);
    setResult('');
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
  const amount = (test: SkillTest) => t(exercise.hold ? 'journey.seconds' : 'journey.reps', { count: test.value });
  const saveTest = async () => {
    const value = Number(result);
    if (!Number.isInteger(value) || value < 1) {
      setError(t(exercise.hold ? 'errors.seconds' : 'errors.reps'));
      return;
    }
    const beats = sp.state === 'now' && sp.toBeat !== undefined && value > sp.toBeat.value && today > sp.toBeat.on;
    const ok = await save(
      () =>
        addMicroSet(db, {
          profileId: profile.id,
          exerciseId: exercise.id,
          at: localDateTime(new Date()),
          ...(exercise.hold ? { seconds: value } : { reps: value }),
          test: true,
          source: 'tap',
        }),
      beats ? t('journey.unlocked', { sound: sp.step.sound[lang] }) : t('journey.testSaved'),
    );
    if (!ok) return;
    // The tap on "save" plays what it unlocked.
    if (beats) playStepSound(journey, index);
    setTesting(false);
    setResult('');
    // Stay on this step, so the message and its sound are in view.
    setPicked(sp.step.id);
  };

  const goal = () => {
    if (sp.state === 'done') return sp.known ? t('journey.known') : t('journey.free');
    if (sp.state === 'next') return t('journey.locked');
    if (sp.step.goal.kind === 'practise') {
      return t('journey.practise', { done: sp.days ?? 0, count: sp.step.goal.days });
    }
    return sp.toBeat
      ? t('journey.beat', { result: amount(sp.toBeat), date: dateText(sp.toBeat.on) })
      : t('journey.firstTest');
  };

  return (
    <section className="card journey" aria-labelledby="journey-title">
      <h3 id="journey-title">{t('journey.title')}</h3>
      <p className="muted">{t('journey.intro')}</p>
      <span id={`${resultId}-choose`} hidden>
        {t('journey.choose')}
      </span>
      {areas.map((area) => (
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
                  aria-pressed={j.id === journey.id}
                  onClick={() => {
                    setChosen(j.id);
                    pick(undefined);
                  }}
                >
                  {j.name[lang]}
                </button>
              ))}
          </div>
        </div>
      ))}
      <p>{journey.summary[lang]}</p>

      <ol className="journey-map">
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
      </ol>

      <div className="subcard">
        <div aria-live="polite">
          <h4>{exercise.name[lang]}</h4>
          <p>{run ? goal() : t('journey.notStarted')}</p>
        </div>
        {sp.best && <p className="muted">{t('journey.best', { result: amount(sp.best) })}</p>}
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
              <div className="actions">
                <button
                  type="button"
                  onClick={() =>
                    void save(
                      () =>
                        addMicroSet(db, {
                          profileId: profile.id,
                          exerciseId: exercise.id,
                          at: localDateTime(new Date()),
                          source: 'tap',
                        }),
                      t('journey.setSaved'),
                    )
                  }
                >
                  {t('journey.addSet')}
                </button>
                {sp.step.goal.kind === 'beat' && (
                  <button type="button" className="ghost" onClick={() => setTesting(true)}>
                    {t('journey.test')}
                  </button>
                )}
              </div>
            )}
            {setsToday.length > 0 && (
              <p className="muted">
                {t('journey.setsToday', { count: setsToday.length })}{' '}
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
        {run && sp.state !== 'next' && !paused && (
          <JourneyWeek key={exercise.id} profile={profile} today={today} exercise={exercise} journeyId={journey.id} />
        )}
        {run && paused && <p className="muted">{t('journey.paused')}</p>}
        <div className="actions">
          {!run && !paused && (
            <button type="button" onClick={() => void save(() => startJourney(db, profile.id, journey.id, today))}>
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
          <button type="button" className="ghost" onClick={() => playStepSound(journey, index)}>
            {t('journey.listen', { sound: sp.step.sound[lang] })}
          </button>
        </div>
      </div>
      {run && progress.finished && <p className="ok">{t('journey.finished')}</p>}
      <p role="status" className="ok">
        {message}
      </p>
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
