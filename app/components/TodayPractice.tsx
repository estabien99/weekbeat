import { useTranslation } from 'react-i18next';
import { pathById, pathProgress, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { BLOCK_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { pathGoalText } from '../pathGoal.ts';
import { usePathHistory, usePracticeData } from '../practiceData.ts';
import { BlockToday } from './BlockToday.tsx';

/** Heute (#66): the running Übungsblock and the current step of the person's path, each only when there is one. */
export function TodayPractice({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const data = usePracticeData(profile, today);
  const history = usePathHistory(profile);
  const exercises = useExercises(lang);
  if (data === undefined || history === undefined || exercises === undefined) return null;

  const { active, enrollment } = data;
  const path = enrollment ? pathById(enrollment.pathId) : undefined;
  const progress =
    enrollment && path
      ? pathProgress({
          enrollment,
          path,
          profile,
          logs: history.logs,
          planned: history.planned,
          catalogue: activityCatalogue,
          blocks: data.blocks,
          rules: knowledgeRules,
          today,
          exercises,
        })
      : undefined;
  const step = progress?.current !== undefined ? progress.steps[progress.current] : undefined;

  return (
    <>
      {active && (
        <div className="card">
          <BlockToday
            profile={profile}
            block={active}
            exercise={exercises.find((e) => e.id === active.exerciseId)}
            sets={data.sets}
            today={today}
          />
          <div className="actions">
            <a className="btn" href={BLOCK_HASH}>
              {t('today.blockMore')}
            </a>
          </div>
        </div>
      )}
      {progress && path && step && progress.current !== undefined && (
        <div className="card">
          <p className="eyebrow">{t('today.stepCard', { name: path.name[lang] })}</p>
          <h3>{step.step.title[lang]}</h3>
          <p>{pathGoalText(t, lang, step.step)}</p>
          <p className="muted">{t('today.stepOf', { n: progress.current + 1, of: path.steps.length })}</p>
          <div className="actions">
            <a className="btn" href={RHYTHM_HASH}>
              {t('today.toPath')}
            </a>
          </div>
        </div>
      )}
    </>
  );
}
