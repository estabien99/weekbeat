import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MICRO_MINUTES,
  addMicroSet,
  logMicro,
  type Lang,
  type LoggedActivity,
  type PlannedSnack,
  type PracticeSet,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localDateTime } from '../format.ts';
import { quickSet } from '../quickSet.ts';
import { snackDone, snackName } from '../snackName.ts';
import { MoveSnack } from './MoveSnack.tsx';

/** Woche: a day's exercise snacks and short breaks (#139, #288); today's are done with one tap. */
export function SnackDays({
  profile,
  today,
  snacks,
  logs,
  sets,
}: {
  profile: Profile;
  today: string;
  /** What stands on one day. */
  snacks: readonly PlannedSnack[];
  logs: readonly LoggedActivity[];
  sets: readonly PracticeSet[];
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [error, setError] = useState('');
  if (snacks.length === 0) return null;
  const actOn = (s: PlannedSnack): { text: string; run: () => Promise<unknown> } | undefined => {
    const at = localDateTime(new Date());
    if (s.routineId !== undefined) {
      const { routineId } = s;
      return {
        text: t('breakCard.set', { count: MICRO_MINUTES.min }),
        run: () => logMicro(db, { profileId: profile.id, routineId, at, minutes: MICRO_MINUTES.min }),
      };
    }
    const exercise = exerciseLibrary.find((e) => e.id === s.exerciseId);
    if (!exercise) return undefined;
    const quick = quickSet(t, sets, profile.id, exercise);
    return {
      text: t('snack.set') + quick.suffix,
      run: () =>
        addMicroSet(db, { profileId: profile.id, exerciseId: exercise.id, at, ...quick.amount, source: 'tap' }),
    };
  };
  return (
    <>
      <ul className="snack-days" aria-label={t('week.short')}>
        {snacks.map((s) => {
          const name = snackName(s, lang);
          const done = snackDone(s, logs, sets);
          const act = s.on === today && !done ? actOn(s) : undefined;
          return (
            <li key={s.id}>
              <span>
                {t(s.routineId !== undefined ? 'breakCard.short' : 'snack.inWeek', { name })}
                {s.part && ` · ${t(`setup.times.parts.${s.part}`)}`}
                {done && <span className="ok"> · {t('today.dayState.done')}</span>}
              </span>
              {act && (
                <button
                  type="button"
                  className="ghost"
                  aria-label={`${act.text}: ${name}`}
                  onClick={() => {
                    setError('');
                    act.run().catch((e: unknown) => setError(errorText(t, e)));
                  }}
                >
                  {act.text}
                </button>
              )}
              {!done && s.on >= today && <MoveSnack profile={profile} snack={s} today={today} />}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
