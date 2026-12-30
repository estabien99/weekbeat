import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addMicroSet,
  journeyProgress,
  removePracticeSet,
  removeSnack,
  type Lang,
  type PlannedSet,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { stepGoal } from '../journeyText.ts';
import { isPlain } from '../plain.ts';
import { quickSet } from '../quickSet.ts';
import { lastSetToday } from '../setDone.ts';
import { useDateText } from '../useDateText.ts';
import { SetDone } from './SetDone.tsx';

/** Heute: today's exercise snacks (#139), each with what was picked, why, and what to do. Nothing when there is none. */
export function SnackCard({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [error, setError] = useState('');
  const data = useLiveQuery(async () => {
    const [snacks, journey] = await Promise.all([
      db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
      loadJourneyData(profile.id),
    ]);
    return { ...journey, snacks: snacks.filter((s): s is PlannedSet => s.on === today && s.exerciseId !== undefined) };
  }, [profile.id, today]);
  if (!data || data.snacks.length === 0) return null;

  const done = async (snack: PlannedSet, amount: ReturnType<typeof quickSet>['amount']) => {
    setError('');
    try {
      await addMicroSet(db, {
        profileId: profile.id,
        exerciseId: snack.exerciseId,
        at: localDateTime(new Date()),
        ...amount,
        source: 'tap',
      });
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  return (
    <>
      {data.snacks.map((s) => {
        const exercise = exerciseLibrary.find((e) => e.id === s.exerciseId);
        if (!exercise) return null;
        const journey = journeys.find((j) => j.id === s.journeyId);
        const name = exercise.name[lang];
        const run = journey && data.runs.find((r) => r.journeyId === journey.id);
        const progress = run && journeyProgress({ ...data, journey, run, exercises: exerciseLibrary });
        const step = progress?.steps.find((x) => x.state === 'now' && x.step.exerciseId === s.exerciseId);
        const last = lastSetToday(data.sets, [s.exerciseId], today);
        const quick = quickSet(t, data.sets, profile.id, exercise);
        return (
          <section key={s.id} className="card stack snack-card" aria-labelledby={`snack-${s.id}`}>
            <p className="eyebrow">{t('snack.eyebrow')}</p>
            <h3 id={`snack-${s.id}`}>{name}</h3>
            <p className="muted">
              {journey ? t('snack.why', { journey: journey.name[lang] }) : t('snack.whyOwn')} {t('snack.what')}
            </p>
            {step && !last && <p>{stepGoal(t, dateText, step, exercise)}</p>}
            <ol className="steps">
              {exercise.steps[lang].map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
            <p>
              <a href={exerciseHash(exercise.id)}>{t('journey.details')}</a>
            </p>
            <div role="status">
              {last && <p className="ok">{t(isPlain(profile) ? 'snack.donePlain' : 'snack.done')}</p>}
            </div>
            {last && (
              <>
                <SetDone progress={progress} set={last} today={today} />
                <div className="actions">
                  <button type="button" className="ghost" onClick={() => void removePracticeSet(db, last.id)}>
                    {t('practice.undo')}
                  </button>
                </div>
              </>
            )}
            {!last && (
              <div className="actions">
                <button
                  type="button"
                  aria-label={t('snack.setLabel', { name }) + quick.suffix}
                  onClick={() => void done(s, quick.amount)}
                >
                  {t('snack.set')}
                  {quick.suffix}
                </button>
                <button
                  type="button"
                  className="ghost"
                  aria-label={t('snack.notTodayLabel', { name })}
                  onClick={() => void removeSnack(db, s.id)}
                >
                  {t('snack.notToday')}
                </button>
              </div>
            )}
          </section>
        );
      })}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
