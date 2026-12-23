import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  INSTRUMENTS,
  ValidationError,
  addMicroSet,
  focusRun,
  isPaused,
  removePracticeSet,
  type JourneyProgress,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { rhythmOf } from '../forkGate.ts';
import { localDateTime } from '../format.ts';
import { stepGoal } from '../journeyText.ts';
import { pathGoalText } from '../pathGoal.ts';
import { JOURNEY_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { usePathWorld } from '../practiceData.ts';
import { useDateText } from '../useDateText.ts';

/** A ring per step, from the inside out: full when met, dashed for the current one. The text beside it says the same. */
function JourneyRecord({ progress }: { progress?: JourneyProgress }) {
  const steps = progress?.steps ?? [];
  const gap = 30 / Math.max(steps.length, 1);
  return (
    <svg className="journey-record" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="record" cx="50" cy="50" r="49" />
      {steps.map((s, i) => (
        <circle
          key={s.step.id}
          className={`ring-note ${INSTRUMENTS[i % INSTRUMENTS.length]} ${s.state}`}
          cx="50"
          cy="50"
          r={15 + (i + 0.5) * gap}
          strokeWidth={s.state === 'done' ? gap * 0.68 : s.state === 'now' ? 2 : 1}
          strokeDasharray={s.state === 'now' ? '1 4' : undefined}
        />
      ))}
      <circle className="record-hole" cx="50" cy="50" r="8" />
    </svg>
  );
}

/** "You are here" on the Pfad (#139): the journey in focus, its current step and the one thing to do about it. */
export function JourneyNow({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(async () => {
    const [runs, sets, blocks] = await Promise.all([
      db.journeyRuns.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { runs, sets, blocks };
  }, [profile.id]);
  if (!data) return null;

  const focus = focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const sp = focus?.progress.current !== undefined ? focus.progress.steps[focus.progress.current] : undefined;
  const exercise = sp && exerciseLibrary.find((e) => e.id === sp.step.exerciseId);
  const paused = isPaused(profile, today);
  const save = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  if (focus?.progress.atFork) {
    const rhythm = world && rhythmOf(focus.journey, profile, world, today);
    if (!rhythm) return null;
    return (
      <section className="hero journey-now" aria-labelledby="journey-now">
        <div className="journey-now-head">
          <JourneyRecord progress={focus.progress} />
          <div>
            <p className="eyebrow">{focus.journey.name[lang]}</p>
            <h3 className="hero-title" id="journey-now">
              {t(rhythm.met ? 'journey.fork.discovered' : 'journey.fork.hidden')}
            </h3>
          </div>
        </div>
        <p>
          {rhythm.met
            ? t('journey.fork.choose')
            : `${t('journey.fork.waiting', { name: rhythm.path.name[lang] })} ${pathGoalText(t, lang, rhythm.step)}`}
        </p>
        <div className="actions">
          <a className="btn cta" href={JOURNEY_HASH}>
            {t('journey.fork.see')}
          </a>
          {!rhythm.met && (
            <a className="btn" href={RHYTHM_HASH}>
              {t(rhythm.walking ? 'path.rhythm.open' : 'path.rhythm.choose')}
            </a>
          )}
        </div>
      </section>
    );
  }

  if (!focus || !sp || !exercise) {
    return (
      <section className="hero journey-now" aria-labelledby="journey-now">
        <div className="journey-now-head">
          <JourneyRecord progress={focus?.progress} />
          <div>
            {focus && <p className="eyebrow">{focus.journey.name[lang]}</p>}
            <h3 className="hero-title" id="journey-now">
              {t(focus ? 'journey.now.finished' : 'journey.now.none')}
            </h3>
            <p className="meta">{t(focus ? 'journey.finished' : 'journey.now.noneText')}</p>
          </div>
        </div>
        <div className="actions">
          <a className="btn cta" href={JOURNEY_HASH}>
            {t(focus ? 'journey.now.chooseNext' : 'journey.choose')}
          </a>
        </div>
      </section>
    );
  }

  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));
  return (
    <section className="hero journey-now" aria-labelledby="journey-now">
      <div className="journey-now-head">
        <JourneyRecord progress={focus.progress} />
        <div>
          <p className="eyebrow">{focus.journey.name[lang]}</p>
          <h3 className="hero-title" id="journey-now">
            {exercise.name[lang]}
          </h3>
          <p className="meta">
            {t('today.stepOf', { n: focus.progress.current! + 1, of: focus.progress.steps.length })}
          </p>
        </div>
      </div>
      <p>{paused ? t('journey.paused') : stepGoal(t, dateText, sp, exercise)}</p>
      <div className="actions">
        {!paused && (
          <button
            type="button"
            className="cta"
            onClick={() =>
              void save(() =>
                addMicroSet(db, {
                  profileId: profile.id,
                  exerciseId: exercise.id,
                  at: localDateTime(new Date()),
                  source: 'tap',
                }),
              )
            }
          >
            {t('journey.addSet')}
          </button>
        )}
        <a className="btn" href={JOURNEY_HASH}>
          {t('journey.now.open')}
        </a>
      </div>
      <div role="status">
        {setsToday.length > 0 && <p className="meta">{t('journey.setsToday', { count: setsToday.length })}</p>}
      </div>
      {setsToday.length > 0 && !paused && (
        <button
          type="button"
          className="ghost undo"
          onClick={() => void save(() => removePracticeSet(db, setsToday.at(-1)!.id))}
        >
          {t('practice.undo')}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
