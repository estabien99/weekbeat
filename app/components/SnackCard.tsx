import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addMicroSet,
  journeyProgress,
  removePracticeSet,
  stepNow,
  type Id,
  type Lang,
  type PlannedSet,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { easierStep } from '../easierStep.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { nowGoal } from '../journeyText.ts';
import { isPlain } from '../plain.ts';
import { quickSet } from '../quickSet.ts';
import { lastSetToday } from '../setDone.ts';
import { useDateText } from '../useDateText.ts';
import { MoveSnack } from './MoveSnack.tsx';
import { SetDone } from './SetDone.tsx';

/** Heute: today's exercise snacks (#139), each with what was picked, why, and what to do. Nothing when there is none. */
export function SnackCard({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [error, setError] = useState('');
  /** Plans the person looks at with the other exercise than the one that stands there first. */
  const [turned, setTurned] = useState<readonly Id[]>([]);
  const data = useLiveQuery(async () => {
    const [snacks, journey] = await Promise.all([
      db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
      loadJourneyData(profile.id),
    ]);
    return { ...journey, snacks: snacks.filter((s): s is PlannedSet => s.on === today && s.exerciseId !== undefined) };
  }, [profile.id, today]);
  if (!data || data.snacks.length === 0) return null;

  const done = async (exerciseId: Id, amount: ReturnType<typeof quickSet>['amount']) => {
    setError('');
    try {
      await addMicroSet(db, {
        profileId: profile.id,
        exerciseId,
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
        const own = exerciseLibrary.find((e) => e.id === s.exerciseId);
        if (!own) return null;
        const journey = journeys.find((j) => j.id === s.journeyId);
        const run = journey && data.runs.find((r) => r.journeyId === journey.id);
        const progress = run && journeyProgress({ ...data, journey, run, exercises: exerciseLibrary });
        const now = stepNow(progress);
        const step = now?.step.exerciseId === s.exerciseId ? now : undefined;
        // What works today, for a step that does not yet (#372).
        const easier = step && easierStep(progress, data.sets);
        const last = lastSetToday(data.sets, [s.exerciseId, ...(easier ? [easier.exercise.id] : [])], today);
        const swapped = !!easier && easier.leads !== turned.includes(s.id);
        const exercise = last
          ? exerciseLibrary.find((e) => e.id === last.exerciseId)!
          : swapped
            ? easier.exercise
            : own;
        const name = exercise.name[lang];
        const turn = () => setTurned(turned.includes(s.id) ? turned.filter((x) => x !== s.id) : [...turned, s.id]);
        const quick = quickSet(t, data.sets, profile.id, exercise);
        return (
          <section key={s.id} className="card stack snack-card" aria-labelledby={`snack-${s.id}`}>
            <p className="eyebrow">{t('snack.eyebrow')}</p>
            <h3 id={`snack-${s.id}`}>{name}</h3>
            <p className="muted">
              {journey ? t('snack.why', { journey: journey.name[lang] }) : t('snack.whyOwn')} {t('snack.what')}
            </p>
            {step && !last && !swapped && <p>{nowGoal(t, dateText, progress!, step, exercise)}</p>}
            {!last && swapped && <p>{t('daySnack.leads', { name: own.name[lang] })}</p>}
            {!last && !swapped && easier?.why === 'stuck' && <p>{t(`daySnack.stuck.${easier.kind}`)}</p>}
            <details>
              <summary>{t('micro.how')}</summary>
              <ol className="steps">
                {exercise.steps[lang].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
              <p>
                <a href={exerciseHash(exercise.id)}>{t('journey.details')}</a>
              </p>
            </details>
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
                  aria-label={`${t('snack.set')}${quick.suffix}: ${name}`}
                  onClick={() => void done(exercise.id, quick.amount)}
                >
                  {t('snack.set')}
                  {quick.suffix}
                </button>
                {easier && (
                  <button type="button" className="ghost" onClick={turn}>
                    {swapped
                      ? t('daySnack.try', { name: own.name[lang] })
                      : easier.why === 'stuck'
                        ? easier.exercise.name[lang]
                        : t('daySnack.notYet')}
                  </button>
                )}
                <MoveSnack profile={profile} snack={s} today={today} />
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
