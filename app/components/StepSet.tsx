import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addMicroSet,
  focusRun,
  inPool,
  isPaused,
  journeyMilestones,
  removePracticeSet,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localDateTime } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { addLabel, todayText } from '../journeyText.ts';
import { isPlain } from '../plain.ts';
import { quickSet } from '../quickSet.ts';
import { lastSetToday } from '../setDone.ts';
import { SetDone } from './SetDone.tsx';

/** Logs a set of the step the person is at, with today's count and a way back. */
export function StepSet({
  profile,
  today,
  children,
}: {
  profile: Profile;
  today: string;
  /** What else can be done with the skill, in the same row. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const data = useLiveQuery(() => loadJourneyData(profile.id), [profile.id]);
  const focus = data && focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const sp = focus?.progress.current === undefined ? undefined : focus.progress.steps[focus.progress.current];
  const exercise = sp && exerciseLibrary.find((e) => e.id === sp.step.exerciseId);
  if (!data || !focus || !sp || !exercise || isPaused(profile, today))
    return <div className="mixer-acts">{children}</div>;

  const save = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const quick = quickSet(t, data.sets, profile.id, exercise);
  const finds = journeyMilestones({ ...focus, ...data, exercises: exerciseLibrary });
  const setsToday = data.sets
    .filter((s) => s.exerciseId === exercise.id && !s.test && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = lastSetToday(
    data.sets,
    focus.progress.steps.map((s) => s.step.exerciseId),
    today,
  );
  const add = () =>
    addMicroSet(db, {
      profileId: profile.id,
      exerciseId: exercise.id,
      at: localDateTime(new Date()),
      ...quick.amount,
      source: 'tap',
    });
  return (
    <>
      <div role="status">
        {setsToday.length > 0 && <p>{todayText(t, exercise, setsToday.length)}</p>}
        {!isPlain(profile) && finds.found.some((f) => f.on === today) && <p>✦ {t('journey.finds.new')}</p>}
      </div>
      {last && <SetDone progress={focus.progress} set={last} today={today} acts="mixer-acts" />}
      {error && <p role="alert">{error}</p>}
      <div className="mixer-acts">
        {!(inPool(exercise) && setsToday.length > 0) && (
          <button type="button" className="main" onClick={() => void save(add)}>
            {addLabel(t, sp, exercise)}
            {quick.suffix}
          </button>
        )}
        {last && (
          <button type="button" className="undo" onClick={() => void save(() => removePracticeSet(db, last.id))}>
            {t('practice.undo')}
          </button>
        )}
        {children}
      </div>
    </>
  );
}
