import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  activeEnrollment,
  focusRun,
  isPaused,
  journeyChallenges,
  pathById,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { challengeOpen, challengeText } from '../challengeText.ts';
import { rhythmOf } from '../forkGate.ts';
import { loadJourneyData } from '../journeyData.ts';
import { mixHash } from '../journeySongs.ts';
import { stepGoal } from '../journeyText.ts';
import { pathGoalText } from '../pathGoal.ts';
import { JOURNEY_HASH } from '../pathPages.ts';
import { isPlain } from '../plain.ts';
import { usePathWorld } from '../practiceData.ts';
import { useDateText } from '../useDateText.ts';
import { JourneyRhythm } from './JourneyRhythm.tsx';
import { TakeRhythm } from './TakeRhythm.tsx';
import { JourneyRecord } from './ui/JourneyRecord.tsx';

/** "You are here" under "Entdecken" (#139): the journey in focus and its current step; the mixer logs its sets. */
export function JourneyNow({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const world = usePathWorld(profile);
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
  const focus = data && focusRun({ journeys, ...data, exercises: exerciseLibrary });
  if (!data || !focus) return null;

  const sp = focus.progress.current !== undefined ? focus.progress.steps[focus.progress.current] : undefined;
  const exercise = sp && exerciseLibrary.find((e) => e.id === sp.step.exerciseId);
  const paused = isPaused(profile, today);
  const plain = isPlain(profile);
  const challenge =
    !plain &&
    challengeOpen(
      profile,
      today,
      journeyChallenges({ ...focus, ...data, exercises: exerciseLibrary, today, restDays: profile.restDays }),
    );
  const can = focus.progress.steps
    .filter((s) => s.state === 'done')
    .map((s) => exerciseLibrary.find((e) => e.id === s.step.exerciseId)!.name[lang]);
  const wink = challenge && (
    <p>
      ★ {t('journey.challenge.title')}: {challengeText(t, focus.journey.finds.unit, challenge.target)}
    </p>
  );

  if (focus.progress.atFork) {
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

  if (!sp || !exercise) {
    return (
      <section className="hero journey-now" aria-labelledby="journey-now">
        <div className="journey-now-head">
          <JourneyRecord journey={focus.journey} progress={focus.progress} />
          <div>
            <p className="eyebrow">{focus.journey.name[lang]}</p>
            <h3 className="hero-title" id="journey-now">
              {t('journey.now.finished')}
            </h3>
            <p className="meta">{t('journey.finished')}</p>
          </div>
        </div>
        {wink}
        <div className="actions">
          {!plain && (
            <a className="btn cta" href={mixHash(focus.run.id)}>
              {t('finale.open')}
            </a>
          )}
          <a className={plain ? 'btn cta' : 'btn'} href={JOURNEY_HASH}>
            {t('journey.now.chooseNext')}
          </a>
        </div>
        <JourneyRhythm profile={profile} today={today} />
      </section>
    );
  }

  return (
    <section className="hero journey-now" aria-labelledby="journey-now">
      <div className="journey-now-head">
        <JourneyRecord journey={focus.journey} progress={focus.progress} />
        <div>
          <p className="eyebrow">{focus.journey.name[lang]}</p>
          <h3 className="hero-title" id="journey-now">
            {exercise.name[lang]}
          </h3>
          {can.length > 0 && <p>{t('journey.now.can', { names: can.join(', ') })}</p>}
          <p className="meta">
            {t('today.stepOf', { n: focus.progress.current! + 1, of: focus.progress.steps.length })}
          </p>
        </div>
      </div>
      <p>{paused ? t('journey.paused') : stepGoal(t, dateText, sp, exercise)}</p>
      {wink}
      <div className="actions">
        <a className="btn" href={JOURNEY_HASH}>
          {t('journey.now.open')}
        </a>
      </div>
      <JourneyRhythm profile={profile} today={today} journey={focus.journey} />
    </section>
  );
}
