import { useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  lastTime,
  saveWorkoutSet,
  setsOf,
  type Exercise,
  type Lang,
  type PlannedSession,
  type Profile,
  type WorkoutSet,
} from '../../core/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localDateTime } from '../format.ts';
import { amountOf } from '../quickSet.ts';
import { useDateText } from '../useDateText.ts';
import { kgText, numbersText } from '../workoutNumbers.ts';
import { RestClock } from './RestClock.tsx';

const WITH_WEIGHT = ['dumbbell', 'kettlebell'] as const;

export interface RunStep {
  index: number;
  set: number;
}

/** What the person managed last time, if they entered it. */
export function LastTime({
  sets,
  session,
  exercise,
}: {
  sets: readonly WorkoutSet[];
  session: PlannedSession;
  exercise: Exercise;
}) {
  const { t } = useTranslation();
  const dateText = useDateText();
  const last = lastTime(sets, session.id, exercise.id);
  return last ? (
    <p className="small">{t('workout.lastTime', { date: dateText(last.on), numbers: numbersText(t, last.sets) })}</p>
  ) : null;
}

/** The guided run through a workout: one set at a time, with the person's own numbers and a clock for the rest (#230). */
export function WorkoutRun({
  name,
  session,
  profile,
  list,
  sets,
  setsFor,
  step,
  onStep,
  onEnd,
  easyStart,
  effort,
  ownNote,
  elapsed,
  easierOf,
  stopNote,
  heading,
}: {
  name: string;
  session: PlannedSession;
  profile: Profile;
  list: readonly Exercise[];
  /** Everything the person entered in workouts so far. */
  sets: readonly WorkoutSet[];
  setsFor: (e: Exercise) => { min: number; max: number } | undefined;
  step: RunStep;
  onStep: (s: RunStep) => void;
  onEnd: () => void;
  /** One set is enough for now; says so with its source. */
  easyStart: ReactNode;
  effort: string | undefined;
  ownNote: string | undefined;
  elapsed: number;
  easierOf: (e: Exercise) => ReactNode;
  stopNote: ReactNode;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [typed, setTyped] = useState<string>();
  const [typedKg, setTypedKg] = useState<string>();
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState<'number' | 'kg'>();
  const [restSince, setRestSince] = useState<number>();
  const [busy, setBusy] = useState(false);

  const current = list[step.index]!;
  const range = setsFor(current);
  const last = step.index === list.length - 1;
  const done = setsOf(sets, session.id, current.id);
  const number = (s: WorkoutSet | undefined) => s?.reps ?? s?.seconds;
  const bySet = (of: readonly WorkoutSet[] | undefined, n: number) => number(of?.find((s) => s.set === n));
  const before = bySet(lastTime(sets, session.id, current.id)?.sets, step.set);
  const own = bySet(done, step.set);
  // This set's own number when it is corrected, else last time's, else the one just done.
  const filled = own ?? before ?? bySet(done, step.set - 1);
  const text = typed ?? String(filled ?? '');
  // The weight goes on from the last set; people enter it where there is one, never because Weekbeat asks for more.
  const weighted = WITH_WEIGHT.some((q) => current.equipment.includes(q)) || current.source.kind === 'own';
  const kgOf = (of: readonly WorkoutSet[] | undefined, n: number) => of?.find((s) => s.set === n)?.kg;
  const filledKg =
    own !== undefined
      ? kgOf(done, step.set)
      : (kgOf(done, step.set - 1) ?? kgOf(lastTime(sets, session.id, current.id)?.sets, step.set));
  const kgInput = typedKg ?? (filledKg === undefined ? '' : kgText(filledKg, lang));
  /** Undefined without a weight, NaN for something that is none. */
  const kg = kgInput.trim() === '' || !weighted ? undefined : Number(kgInput.trim().replace(',', '.'));
  const kgWrong = kg !== undefined && !(kg > 0);
  const by = (n: number) => setTyped(String(Math.max(1, (Number(text) || 0) + n)));

  const go = (to: RunStep) => {
    setTyped(undefined);
    setTypedKg(undefined);
    setError('');
    setWrong(undefined);
    onStep(to);
  };
  const next = () => (last ? onEnd() : go({ index: step.index + 1, set: 1 }));
  const back = () => {
    if (step.set > 1) return go({ index: step.index, set: step.set - 1 });
    const index = step.index - 1;
    go({ index, set: Math.max(1, ...setsOf(sets, session.id, list[index]!.id).map((s) => s.set)) });
  };
  const save = (count: number | undefined) =>
    saveWorkoutSet(db, {
      sessionId: session.id,
      exerciseId: current.id,
      set: step.set,
      at: localDateTime(new Date()),
      ...amountOf(current, count),
      ...(count !== undefined && kg !== undefined ? { kg } : {}),
    });
  /** Going on or stopping right after typing a number keeps it; one that was only filled in was not done. */
  const leave = async (then: () => void) => {
    const count = Number(typed);
    try {
      if (typed && Number.isInteger(count) && count >= 1 && !kgWrong) await save(count);
      then();
    } catch (err) {
      setError(errorText(t, err));
    }
  };
  const setDone = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const count = text.trim() === '' ? undefined : Number(text);
    if (count !== undefined && (!Number.isInteger(count) || count < 1)) {
      setError(t(current.hold ? 'errors.seconds' : 'errors.reps'));
      setWrong('number');
      return;
    }
    if (kgWrong || (kg !== undefined && count === undefined)) {
      setError(t(kgWrong ? 'errors.kg' : current.hold ? 'errors.seconds' : 'errors.reps'));
      setWrong(kgWrong ? 'kg' : 'number');
      return;
    }
    setBusy(true);
    try {
      await save(count);
      setRestSince(Date.now());
      if (range && step.set >= range.max) next();
      else go({ index: step.index, set: step.set + 1 });
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };
  const enough = !range || step.set > range.min;
  // At the start one set is enough, so going on is the first choice then.
  const nextFirst = enough && !!easyStart;

  return (
    <section aria-labelledby="workout-title" className="stack workout">
      <h2 id="workout-title" ref={heading} tabIndex={-1}>
        {t('workout.runTitle', { name, n: step.index + 1, total: list.length })}
      </h2>
      {ownNote && <p className="plan-note">{ownNote}</p>}
      <p className="muted">{t('workout.elapsed', { elapsed, total: session.durationMin })}</p>
      <section className="card stack" aria-labelledby="workout-current">
        <h3 id="workout-current">{current.name[lang]}</h3>
        {current.sides && <p className="muted">{t(`exercises.sides.${current.sides}`)}</p>}
        {/* Known after the first set: folded away, so the next number is in reach without scrolling. */}
        <details key={`${current.id}-${step.set > 1}`} open={step.set === 1} className="journey-choose">
          <summary>{t('workout.how')}</summary>
          <ol className="steps">
            {current.steps[lang].map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </details>
        {easierOf(current)}
      </section>
      <form className="card stack" aria-labelledby="workout-set" noValidate onSubmit={(e) => void setDone(e)}>
        {restSince !== undefined && (
          <RestClock since={restSince} restSec={profile.restSec} profileId={session.profileId} />
        )}
        <h3 id="workout-set">
          {range
            ? t('workout.setOf', { set: step.set, min: range.min, max: range.max })
            : t('workout.setNumber', { set: step.set })}
        </h3>
        <LastTime sets={sets} session={session} exercise={current} />
        {done.length > 0 && <p className="small">{t('workout.today', { numbers: numbersText(t, done) })}</p>}
        <div className="how-many">
          <label htmlFor="workout-number">
            {t(`workout.${current.hold ? 'seconds' : 'reps'}${current.sides === 'each' ? 'Side' : ''}`)}
          </label>
          <div className="actions">
            <button type="button" className="ghost" aria-label={t('setDone.less')} onClick={() => by(-1)}>
              −
            </button>
            <input
              id="workout-number"
              type="number"
              inputMode="numeric"
              min={1}
              value={text}
              aria-invalid={wrong === 'number' ? true : undefined}
              aria-describedby={error ? 'workout-number-hint workout-number-error' : 'workout-number-hint'}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button type="button" className="ghost" aria-label={t('setDone.more')} onClick={() => by(1)}>
              +
            </button>
          </div>
          <p className="muted small" id="workout-number-hint">
            {t(own === undefined && before !== undefined ? 'workout.numberFromLast' : 'workout.numberHint')}
          </p>
          {weighted && (
            <>
              <label htmlFor="workout-kg">{t('workout.kg')}</label>
              <input
                id="workout-kg"
                className="kg"
                inputMode="decimal"
                autoComplete="off"
                value={kgInput}
                aria-invalid={wrong === 'kg' ? true : undefined}
                aria-describedby={wrong === 'kg' ? 'workout-number-error' : undefined}
                onChange={(e) => setTypedKg(e.target.value)}
              />
            </>
          )}
        </div>
        {error && (
          <p id="workout-number-error" role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="submit" className={nextFirst ? 'ghost' : 'cta'}>
            {t('workout.setDone')}
          </button>
          {enough && (
            <button type="button" className={nextFirst ? 'cta' : undefined} onClick={() => void leave(next)}>
              {last ? t('workout.finish') : t('workout.nextExercise')}
            </button>
          )}
          {(step.set > 1 || step.index > 0) && (
            <button type="button" className="ghost" onClick={back}>
              {t('workout.setBack')}
            </button>
          )}
          <button type="button" className="ghost" onClick={() => void leave(onEnd)}>
            {t('workout.stop')}
          </button>
        </div>
        {easyStart}
        {effort && <p>{effort}</p>}
        {!ownNote && restSince === undefined && <p className="muted">{t('workout.rest')}</p>}
      </form>
      {stopNote}
    </section>
  );
}
