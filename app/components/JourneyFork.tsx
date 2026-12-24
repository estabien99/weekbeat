import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  activeEnrollment,
  isPaused,
  pathById,
  takeBranch,
  type Journey,
  type JourneyProgress,
  type JourneyRun,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { db } from '../db.ts';
import { rhythmOf } from '../forkGate.ts';
import { pathGoalText } from '../pathGoal.ts';
import { usePathWorld } from '../practiceData.ts';
import { TakeRhythm } from './TakeRhythm.tsx';

/**
 * A journey's fork (#139): first a riddle with its two keys, a skill and a weekly rhythm; then the directions to
 * choose from. The one not taken stays open, and changing direction keeps everything done.
 */
export function JourneyFork({
  profile,
  today,
  journey,
  run,
  progress,
  onTaken,
}: {
  profile: Profile;
  today: string;
  journey: Journey;
  run?: JourneyRun;
  progress: JourneyProgress;
  onTaken: (branchId: string, text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  if (!world || !journey.fork) return null;
  const rhythm = rhythmOf(journey, profile, world, today);
  if (!rhythm) return null;

  const { branch } = progress;
  const skill = !!run && progress.steps.slice(0, journey.steps.length).every((s) => s.state === 'done');
  const skillName = exerciseLibrary.find((e) => e.id === journey.steps.at(-1)!.exerciseId)?.name[lang];

  if (!branch && !(skill && rhythm.met)) {
    const key = (met: boolean) => (
      <span className={met ? 'fork-key met' : 'fork-key'} aria-hidden="true">
        {met ? '✓' : ''}
      </span>
    );
    const state = (met: boolean) => (
      <span className="sr-only">{t(met ? 'journey.fork.met' : 'journey.fork.open')}</span>
    );
    return (
      <section className="subcard journey-fork" aria-labelledby="fork-title">
        <h4 id="fork-title">{t('journey.fork.hidden')}</h4>
        <p>{t('journey.fork.hiddenText')}</p>
        <ul className="fork-keys">
          <li>
            {key(skill)}
            <span>
              {state(skill)} <strong>{t('journey.fork.skill', { name: skillName })}</strong>
            </span>
          </li>
          <li>
            {key(rhythm.met)}
            <span>
              {state(rhythm.met)} <strong>{t('journey.fork.rhythm', { name: rhythm.path.name[lang] })}</strong>
              <br />
              {pathGoalText(t, lang, rhythm.step)}{' '}
              {(rhythm.walking || rhythm.weeksMet > 0) &&
                t('path.weeksMet', { done: Math.min(rhythm.weeksMet, rhythm.weeks), target: rhythm.weeks })}
            </span>
          </li>
        </ul>
        {!rhythm.met && !rhythm.walking && !!run && !isPaused(profile, today) && (
          <div className="actions">
            <p className="muted small">{t('journey.fork.countsFrom')}</p>
            <TakeRhythm
              profile={profile}
              today={today}
              pathId={rhythm.path.id}
              switches={!!activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind)}
            />
          </div>
        )}
      </section>
    );
  }

  const take = async (id: string, name: string) => {
    setError('');
    try {
      await takeBranch(db, run!.id, id);
      onTaken(id, t('journey.fork.taken', { name }));
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };
  const directions = (
    <ul className="fork-branches">
      {journey.fork.branches.map((b) => (
        <li key={b.id} className={b.id === branch?.id ? 'current' : undefined}>
          <h5>{b.name[lang]}</h5>
          <p>{b.summary[lang]}</p>
          <p className="muted small">
            {t('journey.fork.sounds', { sounds: b.steps.map((s) => s.sound[lang]).join(', ') })}
          </p>
          {b.id === branch?.id ? (
            <p className="ok">{t('journey.fork.here')}</p>
          ) : (
            <button
              type="button"
              className={branch ? 'ghost' : undefined}
              aria-label={t('journey.fork.takeLabel', { name: b.name[lang] })}
              onClick={() => void take(b.id, b.name[lang])}
            >
              {t('journey.fork.take')}
            </button>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="subcard journey-fork" aria-labelledby="fork-title">
      <h4 id="fork-title">{branch ? t('journey.fork.title') : t('journey.fork.discovered')}</h4>
      {branch ? (
        <>
          <p>{t('journey.fork.following', { name: branch.name[lang] })}</p>
          <details className="journey-choose">
            <summary>{t('journey.fork.see')}</summary>
            {directions}
          </details>
        </>
      ) : (
        <>
          <svg className="fork-picture" viewBox="0 0 200 90" aria-hidden="true">
            <path d="M100 86V60M100 60C100 30 44 50 44 24M100 60C100 30 156 50 156 24" />
            <circle cx="100" cy="58" r="8" />
            <circle className="end" cx="44" cy="18" r="12" />
            <circle className="end" cx="156" cy="18" r="12" />
          </svg>
          <p>{t('journey.fork.discoveredText', { skill: skillName, rhythm: rhythm.path.name[lang] })}</p>
          {directions}
          <p className="muted small">{t('journey.fork.otherStays')}</p>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
