import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addMicroSet,
  focusRun,
  inPool,
  removePracticeSet,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { snackIdeas } from '../daySnack.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { stepGoal } from '../journeyText.ts';
import { quickSet } from '../quickSet.ts';
import { lastSetToday } from '../setDone.ts';
import { useDateText } from '../useDateText.ts';
import { SetDone } from './SetDone.tsx';

/**
 * Heute (#288): one short exercise that always works, open every day, also right after the setup. The open step of
 * the person's skill comes first. An offer: it counts no days and says nothing about days without one. On a day with
 * a practice of the person's own (`SnackCard`) that one stands here instead.
 */
export function DaySnack({ profile, today }: { profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const [turn, setTurn] = useState(0);
  /** The person asked for one more after today's was done. */
  const [again, setAgain] = useState(false);
  const [error, setError] = useState('');
  const data = useLiveQuery(async () => {
    const [journey, snacks] = await Promise.all([
      loadJourneyData(profile.id),
      db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
    ]);
    return { ...journey, planned: snacks.some((s) => s.on === today) };
  }, [profile.id, today]);
  if (!data || data.planned) return null;

  const focus = focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const sp = focus?.progress.current === undefined ? undefined : focus.progress.steps[focus.progress.current];
  const step = sp && exerciseLibrary.find((e) => e.id === sp.step.exerciseId);
  const own = step && !inPool(step) ? step : undefined;
  const ideas = snackIdeas(profile, today, own);
  const idea = ideas[turn % ideas.length]!;
  const { exercise, place } = idea;
  const mine = [
    ...ideas.map((i) => i.exercise.id),
    ...(own ? focus!.progress.steps.map((s) => s.step.exerciseId) : []),
  ];
  const done = lastSetToday(data.sets, mine, today);
  const doneName = done && exerciseLibrary.find((e) => e.id === done.exerciseId)?.name[lang];
  const name = exercise.name[lang];
  const quick = quickSet(t, data.sets, profile.id, exercise);
  const equipment = exercise.equipment.filter((q) => q !== 'none');

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      setAgain(false);
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  return (
    <section className="card stack day-snack" aria-labelledby="day-snack">
      <p className="eyebrow">
        {exercise === own && !(done && !again)
          ? t('week.journey', { name: focus!.journey.name[lang] })
          : t('daySnack.eyebrow')}
      </p>
      <div>
        <h3 id="day-snack">{done && !again ? t('daySnack.doneTitle') : name}</h3>
        <div role="status">{done && !again && <p className="ok">{t('daySnack.done', { name: doneName })}</p>}</div>
      </div>
      {done && !again && <SetDone progress={focus?.progress} set={done} today={today} />}
      {done && !again ? (
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setTurn(turn + 1);
              setAgain(true);
            }}
          >
            {t('daySnack.again')}
          </button>
          <button type="button" className="ghost" onClick={() => void run(() => removePracticeSet(db, done.id))}>
            {t('practice.undo')}
          </button>
        </div>
      ) : (
        <>
          <p className="muted">
            {place && `${t(`daySnack.place.${place}`)} `}
            {t('snack.what')}
            {equipment.length > 0 &&
              ` ${t('micro.needs', { list: equipment.map((q) => t(`equipment.${q}`)).join(', ') })}`}
          </p>
          {exercise === own && <p>{stepGoal(t, dateText, sp!, exercise)}</p>}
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
              aria-label={t('snack.setLabel', { name }) + quick.suffix}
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
            <button type="button" className="ghost" onClick={() => setTurn(turn + 1)}>
              {t('daySnack.other')}
            </button>
          </div>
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
