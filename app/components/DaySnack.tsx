import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addMicroSet,
  focusRun,
  inPool,
  removePracticeSet,
  stepNow,
  type Exercise,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { POOL_SPORT } from '../aim.ts';
import { snackIdeas } from '../daySnack.ts';
import { easierStep } from '../easierStep.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { nowGoal } from '../journeyText.ts';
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
    const logs = await db.loggedActivities.where('profileId').equals(profile.id).toArray();
    const swam = logs.some((l) => l.activityTypeId === POOL_SPORT && l.start.startsWith(today));
    return { ...journey, swam, planned: snacks.some((s) => s.on === today) };
  }, [profile.id, today]);
  if (!data || data.planned) return null;

  const focus = focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const sp = stepNow(focus?.progress);
  const step = sp && exerciseLibrary.find((e) => e.id === sp.step.exerciseId);
  // A step in the water has its place on a day the person went swimming (#372).
  const own = step && (!inPool(step) || data.swam) ? step : undefined;
  const easier = own && easierStep(focus?.progress, data.sets);
  const [first, second] = easier?.leads ? [easier.exercise, own] : [own, easier?.exercise];
  const ideas = snackIdeas(profile, today, first, second ? [second] : []);
  const show = (x: Exercise) => setTurn(ideas.findIndex((i) => i.exercise === x));
  const idea = ideas[turn % ideas.length]!;
  const { exercise, place } = idea;
  const mine = [
    ...ideas.map((i) => i.exercise.id),
    ...(own ? focus!.progress.steps.map((s) => s.step.exerciseId) : []),
  ];
  const done = lastSetToday(data.sets, mine, today);
  const doneExercise = done && exerciseLibrary.find((e) => e.id === done.exerciseId);
  const doneName = doneExercise?.name[lang];
  const doneIn = !!doneExercise && inPool(doneExercise);
  const name = exercise.name[lang];
  const water = inPool(exercise);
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
        {(exercise === own || exercise === easier?.exercise) && !(done && !again)
          ? t('week.journey', { name: focus!.journey.name[lang] })
          : t('daySnack.eyebrow')}
      </p>
      <div>
        <h3 id="day-snack">{done && !again ? t('daySnack.doneTitle') : name}</h3>
        <div role="status">
          {done && !again && (
            <p className="ok">{t(doneIn ? 'journey.pool.saved' : 'daySnack.done', { name: doneName })}</p>
          )}
        </div>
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
            {t(water ? 'daySnack.swam' : 'snack.what')}
            {equipment.length > 0 &&
              ` ${t('micro.needs', { list: equipment.map((q) => t(`equipment.${q}`)).join(', ') })}`}
          </p>
          {exercise === own && <p>{nowGoal(t, dateText, focus!.progress, sp!, exercise)}</p>}
          {exercise === easier?.exercise && <p>{t('daySnack.leads', { name: own!.name[lang] })}</p>}
          {exercise === own && easier?.why === 'stuck' && (
            <div className="subcard stack">
              <p>{t(`daySnack.stuck.${easier.kind}`)}</p>
              <div className="actions">
                <button type="button" className="ghost" onClick={() => show(easier.exercise)}>
                  {easier.exercise.name[lang]}
                </button>
              </div>
            </div>
          )}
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
              aria-label={water ? undefined : `${t('snack.set')}${quick.suffix}: ${name}`}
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
              {t(water ? 'journey.pool.add' : 'snack.set')}
              {quick.suffix}
            </button>
            {exercise === own && easier?.why === 'untried' && (
              <button type="button" className="ghost" onClick={() => show(easier.exercise)}>
                {t('daySnack.notYet')}
              </button>
            )}
            {exercise === easier?.exercise && (
              <button type="button" className="ghost" onClick={() => show(own!)}>
                {t('daySnack.try', { name: own!.name[lang] })}
              </button>
            )}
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
