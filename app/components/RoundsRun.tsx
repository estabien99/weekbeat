import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { Exercise, Lang } from '../../core/index.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { clock, keepScreenOn, tone } from '../intervalClock.ts';

/** The exercises of one round with their repetitions (#349). */
export function RoundList({ list, reps }: { list: readonly Exercise[]; reps: readonly number[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <ol className="round-list">
      {list.map((e, i) => (
        <li key={e.id}>
          <span className="round-reps">{t('rounds.times', { count: reps[i] })}</span>
          <span>
            <a href={exerciseHash(e.id)}>{e.name[lang]}</a>
            {e.sides === 'alternating' && <span className="muted small"> {t('rounds.bothSides')}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** As many rounds as the time allows (#349): the time runs down, a tap counts a round. */
export function RoundsRun({
  name,
  minutes,
  list,
  reps,
  rounds,
  onRounds,
  heading,
  onEnd,
}: {
  name: string;
  minutes: number;
  list: readonly Exercise[];
  reps: readonly number[];
  rounds: number;
  onRounds: (n: number) => void;
  heading: RefObject<HTMLHeadingElement | null>;
  onEnd: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  // Time already run, and since when it runs again; without `since` it is paused.
  const [run, setRun] = useState<{ before: number; since?: number }>(() => ({ before: 0, since: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  const elapsed = run.before + (run.since === undefined ? 0 : Math.max(0, now - run.since));
  const left = Math.max(0, minutes * 60 - Math.floor(elapsed / 1000));
  const paused = run.since === undefined;
  const over = left === 0;

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    const off = keepScreenOn();
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [paused]);
  const told = useRef(false);
  useEffect(() => {
    if (!over || told.current) return;
    told.current = true;
    tone(false);
    onEnd();
  }, [over, onEnd]);

  return (
    <section aria-labelledby="workout-title" className="stack workout">
      <h2 id="workout-title" ref={heading} tabIndex={-1}>
        {name}
      </h2>
      <section className="card stack interval hard" aria-labelledby="rounds-now">
        <h3 id="rounds-now">{t('rounds.one')}</h3>
        <p className="interval-clock" role="timer">
          {clock(left)}
        </p>
        <RoundList list={list} reps={reps} />
        <button type="button" className="cta" onClick={() => onRounds(rounds + 1)}>
          {t('rounds.done')}
        </button>
        <p role="status" className="round-count">
          {t('rounds.count', { count: rounds })}
        </p>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              const time = Date.now();
              setNow(time);
              setRun(paused ? { before: run.before, since: time } : { before: run.before + (time - run.since!) });
            }}
          >
            {t(paused ? 'intervals.resume' : 'intervals.pause')}
          </button>
          {rounds > 0 && (
            <button type="button" className="ghost" onClick={() => onRounds(rounds - 1)}>
              {t('rounds.back')}
            </button>
          )}
          <button type="button" className="ghost" onClick={onEnd}>
            {t('workout.stop')}
          </button>
        </div>
        <p>{t('rounds.how')}</p>
      </section>
      <details className="journey-choose">
        <summary>{t('rounds.steps')}</summary>
        {list.map((e) => (
          <section key={e.id} aria-label={e.name[lang]}>
            <h4>{e.name[lang]}</h4>
            <ol className="steps">
              {e.steps[lang].map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </section>
        ))}
      </details>
      <p className="notice">{t('workout.stopOnPain')}</p>
    </section>
  );
}
