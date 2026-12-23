import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BLOCK_WEEKS,
  ValidationError,
  blockProgress,
  endBlock,
  isPaused,
  practiceDose,
  practiceUsable,
  saveRetest,
  startBlock,
  type Exercise,
  type Lang,
  type Profile,
  type Weekday,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { weekdayNames } from '../format.ts';
import type { PracticeData } from '../practiceData.ts';
import { BlockToday } from './BlockToday.tsx';

const WEEKS = Array.from({ length: BLOCK_WEEKS.max - BLOCK_WEEKS.min + 1 }, (_, i) => BLOCK_WEEKS.min + i);

/**
 * Übungsblock (#66): 2–4 weeks on one movement. Start with a test, practise on chosen days,
 * retest at the end. Wellness only: no goal beyond "a bit more than before", never to failure.
 */
export function PracticeCard({
  profile,
  data,
  today,
  startWith,
}: {
  profile: Profile;
  data: PracticeData;
  today: string;
  /** Opens the start form with this exercise chosen (from a journey's step). */
  startWith?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercises = useExercises(lang);
  const { active, finished } = data;
  const resting = isPaused(profile, today);
  const exercise = (id: string) => exercises?.find((e) => e.id === id);
  if (exercises === undefined) return null;

  return (
    <section className="card practice" aria-labelledby="practice-title">
      <h3 id="practice-title">{t('practice.title')}</h3>
      {active ? (
        <ActiveBlock profile={profile} data={data} today={today} exercise={exercise(active.exerciseId)} />
      ) : (
        <>
          {finished?.retest && (
            <p className="ok">
              {t('practice.result', {
                name: exercise(finished.exerciseId)?.name[lang] ?? t('practice.unknownExercise'),
                from: finished.test.reps,
                to: finished.retest.reps,
              })}
            </p>
          )}
          {resting ? (
            <p>{t('practice.restingStart')}</p>
          ) : (
            <StartForm key={startWith} profile={profile} today={today} startWith={startWith} />
          )}
        </>
      )}
    </section>
  );
}

function ActiveBlock({
  profile,
  data,
  today,
  exercise,
}: {
  profile: Profile;
  data: PracticeData;
  today: string;
  exercise?: Exercise;
}) {
  const block = data.active!;
  const progress = blockProgress(block, data.sets, profile, today);
  return (
    <>
      <BlockToday profile={profile} block={block} exercise={exercise} sets={data.sets} today={today} />
      {progress.retestDue && <RetestForm blockId={block.id} today={today} />}
      <EndBlock blockId={block.id} today={today} />
    </>
  );
}

function useRun() {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };
  return { error, run };
}

function RetestForm({ blockId, today }: { blockId: string; today: string }) {
  const { t } = useTranslation();
  const [reps, setReps] = useState('');
  const { error, run } = useRun();
  const n = Number(reps);
  return (
    <form
      className="subcard"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => saveRetest(db, blockId, { on: today, reps: n }));
      }}
    >
      <h4>{t('practice.retestTitle')}</h4>
      <p className="muted">{t('practice.testHint')}</p>
      <div className="field">
        <label htmlFor="retest-reps">{t('practice.testReps')}</label>
        <input
          id="retest-reps"
          type="number"
          min={0}
          inputMode="numeric"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
        />
      </div>
      <div className="actions">
        <button type="submit" disabled={reps === '' || !Number.isInteger(n) || n < 0}>
          {t('practice.retestSave')}
        </button>
      </div>
      <p role="alert" className="error">
        {error}
      </p>
    </form>
  );
}

function EndBlock({ blockId, today }: { blockId: string; today: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { error, run } = useRun();
  return (
    <div className="stack">
      <div className="actions">
        <button type="button" className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t('practice.end')}
        </button>
      </div>
      {open && (
        <div className="subcard">
          <p>{t('practice.endHint')}</p>
          <div className="actions">
            <button type="button" className="danger" onClick={() => void run(() => endBlock(db, blockId, today))}>
              {t('practice.endConfirm')}
            </button>
            <button type="button" className="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
      <p role="alert" className="error">
        {error}
      </p>
    </div>
  );
}

function StartForm({ profile, today, startWith }: { profile: Profile; today: string; startWith?: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercises = useExercises(lang) ?? [];
  const usable = exercises.filter((e) => practiceUsable(e, knowledgeRules));
  const names = weekdayNames(i18n.resolvedLanguage);
  const [open, setOpen] = useState(startWith !== undefined);
  const [exerciseId, setExerciseId] = useState(startWith ?? '');
  const [reps, setReps] = useState('');
  const [weeks, setWeeks] = useState<number>(BLOCK_WEEKS.min);
  const [days, setDays] = useState<Weekday[]>([1, 3, 5]);
  const [sets, setSets] = useState<number | undefined>();
  const { error, run } = useRun();

  if (!open) {
    return (
      <>
        <p className="muted">{t('practice.intro')}</p>
        <div className="actions">
          <button type="button" onClick={() => setOpen(true)}>
            {t('practice.start')}
          </button>
        </div>
      </>
    );
  }

  const exercise = usable.find((e) => e.id === exerciseId);
  const n = Number(reps);
  const validReps = reps !== '' && Number.isInteger(n) && n >= 0;
  const dose = exercise && validReps ? practiceDose(exercise, n, knowledgeRules) : undefined;
  const easier = exercise?.easierId ? usable.find((e) => e.id === exercise.easierId) : undefined;
  const setsPerDay = dose ? Math.min(Math.max(sets ?? dose.sets.min, dose.sets.min), dose.sets.max) : undefined;
  const setOptions = dose ? Array.from({ length: dose.sets.max - dose.sets.min + 1 }, (_, i) => dose.sets.min + i) : [];
  const toggle = (d: Weekday) =>
    setDays(days.includes(d) ? days.filter((x) => x !== d) : ([...days, d].sort() as Weekday[]));

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!exercise || !dose || dose.tooHard || setsPerDay === undefined) return;
        void run(() =>
          startBlock(db, {
            profileId: profile.id,
            exerciseId: exercise.id,
            startOn: today,
            weeks,
            weekdays: days,
            setsPerDay,
            test: { on: today, reps: n },
          }),
        );
      }}
    >
      <div className="field">
        <label htmlFor="practice-exercise">{t('practice.exercise')}</label>
        <select id="practice-exercise" value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
          <option value="">{t('practice.exerciseChoose')}</option>
          {usable.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name[lang]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="practice-reps">{t('practice.testReps')}</label>
        <input
          id="practice-reps"
          type="number"
          min={0}
          inputMode="numeric"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
        />
        <p className="muted small">{t('practice.testHint')}</p>
      </div>
      {dose?.tooHard && (
        <div className="subcard">
          <p>{t('practice.tooHard')}</p>
          {easier && (
            <div className="actions">
              <button type="button" className="ghost" onClick={() => setExerciseId(easier.id)}>
                {t('practice.useEasier', { name: easier.name[lang] })}
              </button>
            </div>
          )}
        </div>
      )}
      {dose && !dose.tooHard && (
        <>
          <p>
            <strong>
              {dose.reps.min === dose.reps.max
                ? t('practice.repsEach', { count: dose.reps.max })
                : t('practice.repsRange', { min: dose.reps.min, max: dose.reps.max })}
            </strong>{' '}
            {t('practice.neverToFailure')}
          </p>
          <div className="field">
            <label htmlFor="practice-sets">{t('practice.setsPerDay')}</label>
            <select id="practice-sets" value={setsPerDay} onChange={(e) => setSets(Number(e.target.value))}>
              {setOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <div className="field">
        <label htmlFor="practice-weeks">{t('practice.weeks')}</label>
        <select id="practice-weeks" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
          {WEEKS.map((w) => (
            <option key={w} value={w}>
              {t('practice.weeksOption', { count: w })}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="choices">
        <legend>{t('practice.days')}</legend>
        <div className="choices">
          {names.map((name, i) => (
            <label key={name} className="choice">
              <input
                type="checkbox"
                checked={days.includes((i + 1) as Weekday)}
                onChange={() => toggle((i + 1) as Weekday)}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="actions">
        <button type="submit" disabled={!exercise || !dose || dose.tooHard || days.length === 0}>
          {t('practice.startConfirm')}
        </button>
        <button type="button" className="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </button>
      </div>
      <p role="alert" className="error">
        {error}
      </p>
    </form>
  );
}
