import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, addMicroSet, inPool, removePracticeSet, type Lang, type Profile } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { db } from '../db.ts';
import { localDateTime } from '../format.ts';
import { quickSet } from '../quickSet.ts';
import { journeyFocusFrom, loadJourneyData } from '../journeyData.ts';

/**
 * The first suggestion of the Mikro card (#177): one set of the open step of the journey. It counts for the journey,
 * not for the week's minutes. Nothing without an open step, or when today's exercise snack already is that step.
 */
export function MicroJourney({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [error, setError] = useState('');
  const data = useLiveQuery(async () => {
    const [journey, snacks] = await Promise.all([
      loadJourneyData(profile.id),
      db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { ...journey, snacks: snacks.filter((s) => s.on === today) };
  }, [profile.id, today]);
  const focus = data && journeyFocusFrom(data, profile.id, today);
  const exercise = focus && exerciseLibrary.find((e) => e.id === focus.exerciseId);
  if (!exercise || inPool(exercise) || focus.snacksOn.includes(today)) return null;

  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && !s.blockId && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));
  const quick = quickSet(t, data.sets, profile.id, exercise);
  const equipment = exercise.equipment.filter((q) => q !== 'none');
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  return (
    <>
      <section className="subcard stack micro-journey" aria-labelledby="micro-journey">
        <p className="step">{t('week.journey', { name: focus.journeyName[lang] })}</p>
        <h4 id="micro-journey">{exercise.name[lang]}</h4>
        <p className="muted">
          {t('snack.what')}
          {equipment.length > 0 &&
            ` ${t('micro.needs', { list: equipment.map((q) => t(`equipment.${q}`)).join(', ') })}`}
        </p>
        <details>
          <summary>{t('micro.how')}</summary>
          <ol className="steps">
            {exercise.steps[lang].map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        </details>
        <div className="actions">
          <button
            type="button"
            aria-label={t('snack.setLabel', { name: exercise.name[lang] }) + quick.suffix}
            onClick={() =>
              void run(() =>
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
            {t('snack.set')}
            {quick.suffix}
          </button>
          {setsToday.length > 0 && (
            <button
              type="button"
              className="ghost"
              onClick={() => void run(() => removePracticeSet(db, setsToday.at(-1)!.id))}
            >
              {t('practice.undo')}
            </button>
          )}
        </div>
        <div role="status">
          {setsToday.length > 0 && <p className="ok">{t('journey.setsToday', { count: setsToday.length })}</p>}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      <p className="step">{t('micro.or')}</p>
    </>
  );
}
