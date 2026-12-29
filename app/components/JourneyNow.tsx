import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  activeEnrollment,
  addMicroSet,
  focusRun,
  inPool,
  isPaused,
  journeyChallenges,
  journeyMilestones,
  pathById,
  removePracticeSet,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { challengeOpen, challengeText } from '../challengeText.ts';
import { db } from '../db.ts';
import { rhythmOf } from '../forkGate.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { mixHash } from '../journeySongs.ts';
import { addLabel, stepGoal, todayText } from '../journeyText.ts';
import { pathGoalText } from '../pathGoal.ts';
import { JOURNEY_HASH } from '../pathPages.ts';
import { isPlain } from '../plain.ts';
import { usePathWorld } from '../practiceData.ts';
import { quickSet } from '../quickSet.ts';
import { useDateText } from '../useDateText.ts';
import { JourneyRhythm } from './JourneyRhythm.tsx';
import { TakeRhythm } from './TakeRhythm.tsx';
import { JourneyRecord } from './ui/JourneyRecord.tsx';

/** "You are here" under "Entdecken" (#139): the journey in focus, its current step and the one thing to do about it. */
export function JourneyNow({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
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

  const plain = isPlain(profile);
  const challenge =
    !plain &&
    focus &&
    challengeOpen(
      profile,
      today,
      journeyChallenges({ ...focus, ...data, exercises: exerciseLibrary, today, restDays: profile.restDays }),
    );
  const wink = challenge && (
    <p>
      ★ {t('journey.challenge.title')}: {challengeText(t, focus.journey.finds.unit, challenge.target)}
    </p>
  );

  if (focus?.progress.atFork) {
    const rhythm = world && rhythmOf(focus.journey, profile, world, today);
    if (!rhythm) return null;
    return (
      <section className="hero journey-now" aria-labelledby="journey-now">
        <div className="journey-now-head">
          <JourneyRecord journey={focus.journey} progress={focus.progress} />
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
        {wink}
        <div className="actions">
          <a className="btn cta" href={JOURNEY_HASH}>
            {t('journey.fork.see')}
          </a>
          {!rhythm.met && !rhythm.walking && !paused && (
            <TakeRhythm
              profile={profile}
              today={today}
              pathId={rhythm.path.id}
              switches={!!activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind)}
            />
          )}
        </div>
        <JourneyRhythm profile={profile} today={today} />
      </section>
    );
  }

  if (!focus || !sp || !exercise) {
    return (
      <section className="hero journey-now" aria-labelledby="journey-now">
        <div className="journey-now-head">
          {/* Without a choice the record is empty and only takes room from the words. */}
          {focus && <JourneyRecord journey={focus.journey} progress={focus.progress} />}
          <div>
            {focus && <p className="eyebrow">{focus.journey.name[lang]}</p>}
            <h3 className="hero-title" id="journey-now">
              {t(focus ? 'journey.now.finished' : 'journey.now.none')}
            </h3>
            <p className="meta">{t(focus ? 'journey.finished' : 'journey.now.noneText')}</p>
          </div>
        </div>
        {wink}
        <div className="actions">
          {focus && !plain && (
            <a className="btn cta" href={mixHash(focus.run.id)}>
              {t('finale.open')}
            </a>
          )}
          <a className={focus && !plain ? 'btn' : 'btn cta'} href={JOURNEY_HASH}>
            {t(focus ? 'journey.now.chooseNext' : 'journey.choose')}
          </a>
        </div>
        <JourneyRhythm profile={profile} today={today} />
      </section>
    );
  }

  const quick = quickSet(t, data.sets, profile.id, exercise);
  const finds = journeyMilestones({ ...focus, ...data, exercises: exerciseLibrary });
  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));
  return (
    <section className="hero journey-now" aria-labelledby="journey-now">
      <div className="journey-now-head">
        <JourneyRecord journey={focus.journey} progress={focus.progress} />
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
      {wink}
      <div className="actions">
        {!paused && !(inPool(exercise) && setsToday.length > 0) && (
          <button
            type="button"
            className="cta"
            onClick={() =>
              void save(() =>
                addMicroSet(db, {
                  profileId: profile.id,
                  exerciseId: exercise.id,
                  at: localDateTime(new Date()),
                  ...quick.amount,
                  source: 'tap',
                }),
              )
            }
          >
            {addLabel(t, sp, exercise)}
            {quick.suffix}
          </button>
        )}
        <a className="btn" href={JOURNEY_HASH}>
          {t('journey.now.open')}
        </a>
      </div>
      <div role="status">
        {setsToday.length > 0 && <p className="meta">{todayText(t, exercise, setsToday.length)}</p>}
        {!plain && finds.found.some((f) => f.on === today) && <p>✦ {t('journey.finds.new')}</p>}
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
      <JourneyRhythm profile={profile} today={today} journey={focus.journey} />
    </section>
  );
}
