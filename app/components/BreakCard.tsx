import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MICRO_MINUTES,
  MICRO_ROUTINES,
  breakDone,
  logMicro,
  removeLog,
  removeSnack,
  type Lang,
  type LoggedActivity,
  type Profile,
} from '../../core/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localDateTime } from '../format.ts';
import { comingBreaks } from '../whenDays.ts';

const MINUTES = Array.from({ length: MICRO_MINUTES.max - MICRO_MINUTES.min + 1 }, (_, i) => MICRO_MINUTES.min + i);

/** Heute: the short breaks planned for today (#288), done with one tap. They count as minutes, never as a session. */
export function BreakCard({ profile, today, logs }: { profile: Profile; today: string; logs: LoggedActivity[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [error, setError] = useState('');
  const planned = useLiveQuery(
    async () =>
      comingBreaks(await db.plannedSnacks.where('profileId').equals(profile.id).toArray(), today).filter(
        (s) => s.on === today,
      ),
    [profile.id, today],
  );
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  return (
    <>
      {planned?.map((s) => {
        const routine = MICRO_ROUTINES.find((r) => r.id === s.routineId);
        if (!routine) return null;
        const name = routine.name[lang];
        const done = breakDone(s, logs);
        const log = (minutes: number, at = localDateTime(new Date())) =>
          logMicro(db, { profileId: profile.id, routineId: routine.id, at, minutes });
        return (
          <section key={s.id} className="card stack break-card" aria-labelledby={`${id}-${s.id}`}>
            <p className="eyebrow">
              {t('micro.eyebrow')}
              {s.part && ` · ${t(`setup.times.parts.${s.part}`)}`}
            </p>
            <h3 id={`${id}-${s.id}`}>{name}</h3>
            <p className="muted">{routine.how[lang]}</p>
            <div role="status">{done && <p className="ok">{t('breakCard.done')}</p>}</div>
            {done ? (
              <>
                <div className="field">
                  <label htmlFor={`${id}-min-${s.id}`}>{t('breakCard.minutes')}</label>
                  <select
                    id={`${id}-min-${s.id}`}
                    value={done.durationMin}
                    onChange={(e) => {
                      // Read now: the field shows the saved length again until the new one is in.
                      const minutes = Number(e.target.value);
                      void run(() =>
                        db.transaction('rw', db.profiles, db.loggedActivities, db.plannedSessions, async () => {
                          await removeLog(db, done.id);
                          await log(minutes, done.start.slice(0, 16));
                        }),
                      );
                    }}
                  >
                    {MINUTES.map((m) => (
                      <option key={m} value={m}>
                        {t('today.minutes', { count: m })}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="actions">
                  <button type="button" className="ghost" onClick={() => void run(() => removeLog(db, done.id))}>
                    {t('practice.undo')}
                  </button>
                </div>
              </>
            ) : (
              <div className="actions">
                <button
                  type="button"
                  aria-label={t('breakCard.setLabel', { name, count: MICRO_MINUTES.min })}
                  onClick={() => void run(() => log(MICRO_MINUTES.min))}
                >
                  {t('breakCard.set', { count: MICRO_MINUTES.min })}
                </button>
                <button
                  type="button"
                  className="ghost"
                  aria-label={t('snack.notTodayLabel', { name })}
                  onClick={() => void run(() => removeSnack(db, s.id))}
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
