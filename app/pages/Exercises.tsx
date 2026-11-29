import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  MUSCLE_GROUPS,
  type Equipment,
  type ExerciseCategory,
  type Id,
  type Lang,
  type MuscleGroup,
} from '../../core/index.ts';
import { ExercisePackImport } from '../components/ExercisePackImport.tsx';
import { OwnExerciseForm } from '../components/OwnExerciseForm.tsx';
import { SOURCES_HASH, exerciseHash, takeFlash, useExercises } from '../exerciseLibrary.ts';

type Filter<T> = T | 'all';

/** Ich → Übungen: the library plus own and imported exercises, filtered by type, muscle group and equipment. */
export function Exercises({ activeId }: { activeId?: Id }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [category, setCategory] = useState<Filter<ExerciseCategory>>('all');
  const [muscle, setMuscle] = useState<Filter<MuscleGroup>>('all');
  const [equipment, setEquipment] = useState<Filter<Equipment>>('all');
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState(takeFlash);
  const addButton = useRef<HTMLButtonElement>(null);

  // Sub-page of "Ich": focus starts at the heading, as on the other sub-pages.
  const loaded = exercises !== undefined;
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);

  if (!exercises) return null;
  const shown = exercises.filter(
    (e) =>
      (category === 'all' || e.category === category) &&
      (muscle === 'all' || e.primary.includes(muscle) || e.secondary.includes(muscle)) &&
      (equipment === 'all' || e.equipment.includes(equipment)),
  );
  const filtered = category !== 'all' || muscle !== 'all' || equipment !== 'all';
  const close = (text: string) => {
    setAdding(false);
    setStatus(text);
    addButton.current?.focus();
  };

  return (
    <section aria-labelledby="exercises-title" className="stack">
      <p>
        <a href="#/ich">‹ {t('nav.me')}</a>
      </p>
      <h2 id="exercises-title" ref={heading} tabIndex={-1}>
        {t('exercises.title')}
      </h2>
      <p className="muted">{t('exercises.intro')}</p>
      <p role="status" className="ok">
        {status}
      </p>

      <div className="card">
        {adding ? (
          <OwnExerciseForm createdBy={activeId} onSaved={() => close(t('common.saved'))} onCancel={() => close('')} />
        ) : (
          <div className="actions">
            <button
              ref={addButton}
              type="button"
              onClick={() => {
                setStatus('');
                setAdding(true);
              }}
            >
              {t('exercises.addOwn')}
            </button>
          </div>
        )}
      </div>

      <div className="card stack">
        <div role="group" aria-label={t('exercises.filters')} className="filters">
          <div className="field">
            <label htmlFor={`${id}-category`}>{t('exercises.category')}</label>
            <select
              id={`${id}-category`}
              value={category}
              onChange={(e) => setCategory(e.target.value as Filter<ExerciseCategory>)}
            >
              <option value="all">{t('exercises.all')}</option>
              {EXERCISE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`exerciseCategories.${c}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-muscle`}>{t('exercises.muscle')}</label>
            <select
              id={`${id}-muscle`}
              value={muscle}
              onChange={(e) => setMuscle(e.target.value as Filter<MuscleGroup>)}
            >
              <option value="all">{t('exercises.all')}</option>
              {MUSCLE_GROUPS.map((m) => (
                <option key={m} value={m}>
                  {t(`muscleGroups.${m}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-equipment`}>{t('exercises.equipmentFilter')}</label>
            <select
              id={`${id}-equipment`}
              value={equipment}
              onChange={(e) => setEquipment(e.target.value as Filter<Equipment>)}
            >
              <option value="all">{t('exercises.all')}</option>
              {EQUIPMENT.map((x) => (
                <option key={x} value={x}>
                  {t(`equipment.${x}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="muted" aria-live="polite">
          {t('exercises.count', { count: shown.length })}
        </p>
        {shown.length === 0 ? (
          <div className="stack">
            <p>{t('exercises.noMatch')}</p>
            {filtered && (
              <div className="actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setCategory('all');
                    setMuscle('all');
                    setEquipment('all');
                  }}
                >
                  {t('exercises.resetFilters')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <ul className="link-list exercise-list">
            {shown.map((e) => (
              <li key={e.id}>
                <a href={exerciseHash(e.id)}>
                  <span>
                    <strong>{e.name[lang]}</strong>
                    <span className="muted small">
                      {[
                        t(`exerciseCategories.${e.category}`),
                        ...e.primary.map((m) => t(`muscleGroups.${m}`)),
                        ...(e.source.kind === 'own' ? [t('exercises.own')] : []),
                      ].join(' · ')}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ExercisePackImport />

      <ul className="link-list">
        <li>
          <a href={SOURCES_HASH}>{t('exercises.sourcesLink')}</a>
        </li>
      </ul>
    </section>
  );
}
