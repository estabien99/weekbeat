import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  phaseAt,
  type Exercise,
  type Id,
  type IntervalPhase,
  type Lang,
  type RunWalk,
  type WalkRunData,
} from '../../core/index.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { clock, keepScreenOn, tone } from '../intervalClock.ts';

/** Too short to walk about: a rest. */
const isShort = (p: IntervalPhase) => p.kind === 'easy' && p.seconds < 30;
/** What the person works on: a hard bout or a run (#354). */
const isWork = (p: IntervalPhase) => p.kind === 'hard' || p.kind === 'run';
const phaseKey = (p: IntervalPhase) => `intervals.${isShort(p) ? 'rest' : p.kind}`;

/** A timed workout as it runs (#230): the clock moves on by itself, the person can pause it or stop. */
export function IntervalRun({
  name,
  phases,
  byId,
  heading,
  onEnd,
}: {
  name: string;
  phases: readonly IntervalPhase[];
  byId: ReadonlyMap<Id, Exercise>;
  heading: RefObject<HTMLHeadingElement | null>;
  onEnd: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  // Time already run, and since when it runs again; without `since` it is paused.
  const [run, setRun] = useState<{ before: number; since?: number }>(() => ({ before: 0, since: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  const elapsed = run.before + (run.since === undefined ? 0 : Math.max(0, now - run.since));
  const at = phaseAt(phases, Math.floor(elapsed / 1000));
  const over = at === undefined;
  const phase = at && phases[at.index]!;
  const index = at?.index;
  const kind = phase?.kind;
  const paused = run.since === undefined;

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    const off = keepScreenOn();
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [paused]);
  const last = useRef(index);
  useEffect(() => {
    if (last.current === index) return;
    last.current = index;
    tone(kind === 'hard' || kind === 'run');
    if (over) onEnd();
  }, [index, kind, over, onEnd]);

  if (!at || !phase) return null;
  const exercise = phase.exerciseId ? byId.get(phase.exerciseId) : undefined;
  const easier = exercise?.easierId ? byId.get(exercise.easierId) : undefined;
  const title =
    phase.kind === 'hard' && exercise
      ? phase.reps
        ? t('rounds.move', { count: phase.reps, name: exercise.name[lang] })
        : exercise.name[lang]
      : t(phaseKey(phase));
  const outside = phases.some((p) => p.kind === 'run');
  const bouts = phases.filter(isWork).length;
  const bout = phases.slice(0, at.index + 1).filter(isWork).length;

  return (
    <section aria-labelledby="workout-title" className="stack workout">
      <h2 id="workout-title" ref={heading} tabIndex={-1}>
        {name}
      </h2>
      <section className={`card stack interval ${phase.kind}`} aria-labelledby="interval-now">
        <div aria-live="polite" aria-atomic="true">
          <p className="muted">
            {isWork(phase)
              ? t(phase.kind === 'run' ? 'intervals.runOf' : phase.reps ? 'rounds.minute' : 'intervals.bout', {
                  n: bout,
                  total: bouts,
                })
              : t('intervals.easyPace')}
          </p>
          <h3 id="interval-now">{title}</h3>
          {phase.kind === 'easy' && exercise && <p>{t('intervals.next', { name: exercise.name[lang] })}</p>}
        </div>
        <p className="interval-clock" role="timer">
          {clock(at.leftSec)}
        </p>
        <div className="actions">
          <button
            type="button"
            className="cta"
            onClick={() => {
              const time = Date.now();
              setNow(time);
              setRun(paused ? { before: run.before, since: time } : { before: run.before + (time - run.since!) });
            }}
          >
            {t(paused ? 'intervals.resume' : 'intervals.pause')}
          </button>
          <button type="button" className="ghost" onClick={onEnd}>
            {t('workout.stop')}
          </button>
        </div>
        {phase.kind === 'hard' ? (
          <p>{t(phase.reps ? 'rounds.minuteHow' : 'intervals.hardHow')}</p>
        ) : (
          <p>
            {t(
              outside
                ? `intervals.${phase.kind === 'run' ? 'runHow' : 'walkHow'}`
                : phase.kind === 'warmUp'
                  ? 'intervals.warmUpHow'
                  : isShort(phase)
                    ? 'intervals.restHow'
                    : 'intervals.easyHow',
            )}
          </p>
        )}
        {(phase.kind === 'hard' || phase.kind === 'easy') && exercise && (
          <>
            <ol className="steps">
              {exercise.steps[lang].map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            {easier && (
              <p className="muted small">
                {t('workout.easier')} {easier.name[lang]}
              </p>
            )}
          </>
        )}
      </section>
      <p className="notice">{t('workout.stopOnPain')}</p>
    </section>
  );
}

/** What happens in a timed workout, before it starts. */
export function IntervalPlan({ phases, byId }: { phases: readonly IntervalPhase[]; byId: ReadonlyMap<Id, Exercise> }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <ol className="interval-plan">
      {phases.map((p, i) => {
        const e = p.kind === 'hard' && p.exerciseId ? byId.get(p.exerciseId) : undefined;
        const easier = e?.easierId ? byId.get(e.easierId) : undefined;
        return (
          <li key={i} className={p.kind}>
            <span className="muted small">{clock(p.seconds)}</span>
            <span>
              {e ? <a href={exerciseHash(e.id)}>{e.name[lang]}</a> : t(phaseKey(p))}
              {easier && (
                <span className="muted small">
                  {' '}
                  {t('workout.easier')} <a href={exerciseHash(easier.id)}>{easier.name[lang]}</a>
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What a run with walking breaks is, before it starts (#354). */
export function RunPlan({ data, run }: { data: WalkRunData; run: RunWalk }) {
  const { t } = useTranslation();
  return (
    <ol className="run-plan">
      <li>{t('intervals.before', { count: data.warmUpMin })}</li>
      <li>{t('intervals.runs', { count: run.times, run: run.runMin, walk: run.walkMin })}</li>
      <li>{t('intervals.after', { count: data.coolDownMin })}</li>
    </ol>
  );
}
