import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PATHS,
  ValidationError,
  enrollPath,
  leavePath,
  pathById,
  pathProgress,
  type Lang,
  type PathStep,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { usePathHistory, type PracticeData } from '../practiceData.ts';
import { Segmented } from './ui/Segmented.tsx';

/**
 * Paths (#66): themed steps toward the weekly target. The steps are the same for everyone; where you are on
 * them is derived from your logs and blocks. A week that falls short loses nothing.
 */
export function PathCard({ profile, data, today }: { profile: Profile; data: PracticeData; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [chosen, setChosen] = useState<string | undefined>();
  const [picked, setPicked] = useState<string | undefined>();
  const [error, setError] = useState('');
  const viewId = chosen ?? data.enrollment?.pathId ?? data.microEnrollment?.pathId ?? PATHS[0]!.id;
  const path = pathById(viewId) ?? PATHS[0]!;
  // One long and one micro path at a time (#107): the enrollment of the viewed path's kind.
  const enrolled = path.kind === 'micro' ? data.microEnrollment : data.enrollment;
  const walking = enrolled?.pathId === path.id ? enrolled : undefined;

  const history = usePathHistory(profile);
  if (history === undefined) return null;
  const { logs, planned } = history;

  const progress = walking
    ? pathProgress({
        enrollment: walking,
        path,
        profile,
        logs,
        planned,
        catalogue: activityCatalogue,
        blocks: data.blocks,
        rules: knowledgeRules,
        today,
        exercises: exerciseLibrary,
      })
    : undefined;
  const shown =
    picked && path.steps.some((s) => s.id === picked) ? picked : progress?.steps[progress.current ?? 0]?.step.id;
  const detail = path.steps.find((s) => s.id === shown);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };
  const exerciseName = (id: string) => exerciseLibrary.find((e) => e.id === id)?.name[lang] ?? id;
  const goal = ({ goal: g }: PathStep) => {
    if (g.kind === 'block') {
      if (!g.exerciseIds?.length) return t('path.goal.block');
      return t('path.goal.blockWith', { exercises: g.exerciseIds.map(exerciseName).join(', ') });
    }
    if (g.kind === 'skill') {
      return t('path.goal.skill', { exercise: exerciseName(g.exerciseId) });
    }
    const weeks = t('practice.weeksOption', { count: g.weeks });
    if (g.kind === 'minutes') return t('path.goal.minutes', { minutes: g.minutes, weeks });
    const days = t('path.nDays', { count: g.days });
    if (g.kind === 'micro') return t('path.goal.micro', { days, weeks });
    // Mid-sentence: English names in lower case, German nouns keep their capital.
    const word = (s: string) => (lang === 'en' ? s.toLowerCase() : s);
    const what = [
      ...(g.categories ?? []).map((c) => word(t(`activityCategories.${c}`))),
      ...(g.activityIds ?? []).map((id) => word(activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id)),
      ...(g.minImpact ? [t('path.goal.impact')] : []),
    ].join(t('path.goal.or'));
    return t('path.goal.days', { what, days, weeks });
  };
  const detailProgress = progress?.steps.find((s) => s.step.id === detail?.id);
  const weeklyGoal = detail && detail.goal.kind !== 'block' && detail.goal.kind !== 'skill' ? detail.goal : undefined;

  return (
    <section className="card path" aria-labelledby="paths-title">
      <h3 id="paths-title">{t('path.pathsTitle')}</h3>
      {(['long', 'micro'] as const).map((kind) => (
        <Segmented
          key={kind}
          label={t(`path.choose.${kind}`)}
          options={PATHS.filter((p) => (p.kind ?? 'long') === kind).map((p) => ({ value: p.id, text: p.name[lang] }))}
          value={(path.kind ?? 'long') === kind ? path.id : ''}
          onChange={(v) => {
            setChosen(v);
            setPicked(undefined);
          }}
        />
      ))}
      <p>{path.summary[lang]}</p>
      <ol className="path-steps">
        {path.steps.map((step, i) => {
          const sp = progress?.steps[i];
          return (
            <li key={step.id} className={`node ${sp?.state ?? 'next'}`}>
              <button
                type="button"
                className="node-button"
                aria-pressed={shown === step.id}
                onClick={() => setPicked(step.id)}
              >
                <span className="node-dot" aria-hidden="true">
                  {sp?.state === 'done' ? '✓' : i + 1}
                </span>
                <span>
                  <strong>{step.title[lang]}</strong>
                  {sp && <span className="muted small"> · {t(`path.state.${sp.state}`)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {detail && (
        <div className="subcard" aria-live="polite">
          <h4>{detail.title[lang]}</h4>
          <p>{goal(detail)}</p>
          {detailProgress?.thisWeek && weeklyGoal && (
            <p className="muted">
              {t(weeklyGoal.kind === 'minutes' ? 'path.thisWeekMinutes' : 'path.thisWeek', detailProgress.thisWeek)}
              {weeklyGoal.weeks > 1 &&
                ` · ${t('path.weeksMet', { done: detailProgress.weeksMet ?? 0, target: weeklyGoal.weeks })}`}
            </p>
          )}
          <ul className="muted small">
            {detail.ruleIds.map((id) => (
              <li key={id}>{knowledgeRules.find((r) => r.id === id)?.summary[lang]}</li>
            ))}
          </ul>
        </div>
      )}
      {progress?.finished && <p className="ok">{t('path.finished')}</p>}
      <div className="actions">
        {walking ? (
          <button type="button" className="ghost" onClick={() => void run(() => leavePath(db, walking.id, today))}>
            {t('path.leave')}
          </button>
        ) : (
          <button type="button" onClick={() => void run(() => enrollPath(db, profile.id, path.id, today))}>
            {enrolled ? t('path.switchTo', { name: path.name[lang] }) : t('path.walk', { name: path.name[lang] })}
          </button>
        )}
      </div>
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
