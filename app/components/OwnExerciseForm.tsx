import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EQUIPMENT,
  EXERCISE_CATEGORIES,
  MUSCLE_GROUPS,
  newOwnExercise,
  saveOwnExercise,
  type Equipment,
  type Exercise,
  type ExerciseCategory,
  type Id,
  type MuscleGroup,
} from '../../core/index.ts';
import { db } from '../db.ts';

const toggled = <T,>(list: T[], v: T, on: boolean) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));

/**
 * Add or edit an own exercise, in the person's own words (one language). No amounts: how long or how often comes
 * from the workout, not from the exercise.
 */
export function OwnExerciseForm({
  existing,
  createdBy,
  onSaved,
  onCancel,
}: {
  existing?: Exercise;
  createdBy?: Id;
  onSaved: (e: Exercise) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState(existing?.name.de ?? '');
  const [category, setCategory] = useState<ExerciseCategory>(existing?.category ?? 'strength');
  const [muscles, setMuscles] = useState<MuscleGroup[]>(existing ? [...existing.primary, ...existing.secondary] : []);
  const [equipment, setEquipment] = useState<Equipment[]>(
    existing ? existing.equipment.filter((x) => x !== 'none') : [],
  );
  const [steps, setSteps] = useState(existing?.steps.de.join('\n') ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');

  // Opening the form moves focus to it, so keyboard and screen reader users land on the new fields.
  useEffect(() => heading.current?.focus(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() === '') {
      setError(t('exercises.form.nameMissing'));
      return;
    }
    const built = newOwnExercise(
      {
        name,
        category,
        // In the person's own words there is no main/secondary split: all ticked groups count as main ones.
        primary: MUSCLE_GROUPS.filter((m) => muscles.includes(m)),
        equipment: EQUIPMENT.filter((x) => equipment.includes(x)),
        steps: steps.split('\n'),
        note,
      },
      new Date(),
      createdBy,
      existing?.id,
    );
    // Editing keeps who entered it and when.
    const exercise = existing ? { ...built, source: existing.source } : built;
    const problem = await saveOwnExercise(db, exercise);
    if (problem) setError(t('exercises.form.saveFailed'));
    else onSaved(exercise);
  };

  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate>
      <h4 ref={heading} tabIndex={-1}>
        {existing ? t('common.editNamed', { name: existing.name.de }) : t('exercises.form.new')}
      </h4>
      <p className="muted small">{t('exercises.form.ownWords')}</p>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('exercises.form.name')}</label>
        <input
          id={`${id}-name`}
          value={name}
          required
          autoComplete="off"
          aria-invalid={error === t('exercises.form.nameMissing') || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-category`}>{t('exercises.form.category')}</label>
        <select
          id={`${id}-category`}
          value={category}
          onChange={(e) => setCategory(e.target.value as ExerciseCategory)}
        >
          {EXERCISE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`exerciseCategories.${c}`)}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="choices">
        <legend>{t('exercises.form.muscles')}</legend>
        {MUSCLE_GROUPS.map((m) => (
          <label key={m} className="choice">
            <input
              type="checkbox"
              checked={muscles.includes(m)}
              onChange={(e) => setMuscles(toggled(muscles, m, e.target.checked))}
            />
            <span>{t(`muscleGroups.${m}`)}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="choices">
        <legend>{t('exercises.form.equipment')}</legend>
        {EQUIPMENT.filter((x) => x !== 'none').map((x) => (
          <label key={x} className="choice">
            <input
              type="checkbox"
              checked={equipment.includes(x)}
              onChange={(e) => setEquipment(toggled(equipment, x, e.target.checked))}
            />
            <span>{t(`equipment.${x}`)}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-steps`}>{t('exercises.form.steps')}</label>
        <p className="muted small" id={`${id}-steps-hint`}>
          {t('exercises.form.stepsHint')}
        </p>
        <textarea
          id={`${id}-steps`}
          rows={4}
          value={steps}
          aria-describedby={`${id}-steps-hint`}
          onChange={(e) => setSteps(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-note`}>{t('exercises.form.note')}</label>
        <textarea id={`${id}-note`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('common.save')}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
