import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  getHousehold,
  swapOptions,
  type Exercise,
  type Id,
  type Lang,
  type MuscleGroup,
  type WorkoutSuggestion,
  type WorkoutTemplate,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { meHash } from '../mePages.ts';
import { Chips } from './ui/Chips.tsx';

/**
 * What a bodyweight session is done with (#155): Freeletics or a built-in workout. Weekbeat plans and counts a
 * Freeletics session and shows nothing of its content.
 */

/** What to do for a Freeletics session, in three steps. */
export function FreeleticsSteps({ minutes }: { minutes: number }) {
  const { t } = useTranslation();
  return (
    <section className="card stack" aria-labelledby="freeletics-steps">
      <h3 id="freeletics-steps">{t('means.stepsTitle')}</h3>
      <ol className="steps">
        <li>{t('means.steps.open')}</li>
        <li>{t('means.steps.time', { count: minutes })}</li>
        <li>{t('means.steps.done')}</li>
      </ol>
      <p className="muted small">{t('means.note')}</p>
    </section>
  );
}

/** "Not trained yet this week: …", the reason a workout fits. */
export function FreshGroups({ groups }: { groups: readonly MuscleGroup[] }) {
  const { t, i18n } = useTranslation();
  if (groups.length === 0) return null;
  const list = new Intl.ListFormat(localeOf((i18n.resolvedLanguage ?? 'de') as Lang), { type: 'conjunction' }).format(
    groups.map((g) => t(`muscleGroups.${g}`)),
  );
  return <p className="why">{t('means.fresh', { list })}</p>;
}

/** The workouts to pick from; the first one says why it fits best. */
export function WorkoutChoices({
  suggestions,
  exercises,
  current,
  onTake,
}: {
  suggestions: readonly WorkoutSuggestion[];
  exercises: readonly Exercise[];
  /** The workout the session has now: left out. */
  current?: Id;
  onTake: (s: WorkoutSuggestion) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const best = current ? undefined : suggestions[0];
  const others = suggestions.filter((s) => s !== best && s.template.id !== current);
  const card = (s: WorkoutSuggestion) => {
    const needs = [...new Set(s.built.exerciseIds.flatMap((id) => byId.get(id)?.equipment ?? []))].filter(
      (q) => q !== 'none',
    );
    return (
      <li key={s.template.id} className={s === best ? 'current' : undefined}>
        {s === best && <p className="step">{t('means.best')}</p>}
        <h4>{s.template.name[lang]}</h4>
        <p>{s.template.summary[lang]}</p>
        {s === best && <FreshGroups groups={s.fresh} />}
        <Chips
          items={[
            { text: t('workout.exerciseCount', { count: s.built.exerciseIds.length }) },
            ...(needs.length > 0 ? needs : (['none'] as const)).map((q) => ({ text: t(`equipment.${q}`) })),
          ]}
        />
        <button
          type="button"
          className={s === best ? 'cta' : undefined}
          aria-label={t('means.takeLabel', { name: s.template.name[lang] })}
          onClick={() => onTake(s)}
        >
          {t('means.take')}
        </button>
      </li>
    );
  };
  return (
    <>
      {best && (
        <ul className="workout-choices" aria-label={t('means.best')}>
          {card(best)}
        </ul>
      )}
      <details className="journey-choose">
        <summary>{t('means.other')}</summary>
        <ul className="workout-choices" aria-label={t('means.workouts')}>
          {others.map(card)}
        </ul>
        <p className="small">
          <a href={meHash('gear')}>{t('gear.link')}</a>
        </p>
      </details>
    </>
  );
}

/** Another exercise for the same muscles, in place of one of the workout. */
export function SwapExercise({
  exercise,
  exerciseIds,
  template,
  exercises,
  onSwap,
}: {
  exercise: Exercise;
  exerciseIds: readonly Id[];
  template: WorkoutTemplate;
  exercises: readonly Exercise[];
  onSwap: (to: Exercise) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const gear = useLiveQuery(async () => (await getHousehold(db))?.gear ?? [], []);
  const options = swapOptions(exercise.id, exerciseIds, template, exercises, knowledgeRules, gear);
  if (options.length === 0) return null;
  return (
    <details className="journey-choose">
      <summary aria-label={t('means.swapLabel', { name: exercise.name[lang] })}>{t('means.swap')}</summary>
      <div className="actions">
        {options.map((o) => (
          <button key={o.id} type="button" className="ghost" onClick={() => onSwap(o)}>
            {o.name[lang]}
          </button>
        ))}
      </div>
    </details>
  );
}
