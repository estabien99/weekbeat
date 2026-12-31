import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pathById, pathProgress, removeSnack, type Lang, type PathEnrollment, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localeOf } from '../format.ts';
import { putOnDays } from '../plugIn.ts';
import { pathInputFor, type PathWorld } from '../practiceData.ts';
import { snackName } from '../snackName.ts';
import { comingBreaks, whenBreaks } from '../whenDays.ts';
import { useBreakDays } from '../useBreakDays.ts';
import { BreakDays } from './BreakDays.tsx';

/** The breaks on the stage (#288): the days they have, and room for more. */
export function BreakPlan({
  profile,
  today,
  world,
  enrollment,
}: {
  profile: Profile;
  today: string;
  world: PathWorld;
  enrollment: PathEnrollment;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const snacks = useLiveQuery(() => db.plannedSnacks.where('profileId').equals(profile.id).toArray(), [profile.id]);
  const path = pathById(enrollment.pathId);
  const step = path && pathProgress(pathInputFor(world, profile, enrollment, path, today)).current;
  const when = path && snacks ? whenBreaks(path, profile, today, snacks, step) : undefined;
  const state = useBreakDays(when);
  if (!when || !snacks) return null;
  const coming = comingBreaks(snacks, today).sort((a, b) => a.on.localeCompare(b.on));
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  return (
    <div className="stack">
      {coming.length > 0 && (
        <ul className="break-days" aria-label={t('when.inWeek')}>
          {coming.map((s) => {
            const name = t(s.part ? `when.onPart.${s.part}` : 'when.on', {
              day: day.format(new Date(`${s.on}T12:00`)),
              name: snackName(s, lang),
            });
            return (
              <li key={s.id}>
                <span>{name}</span>
                <button
                  type="button"
                  aria-label={t('when.offLabel', { name })}
                  onClick={() => void run(() => removeSnack(db, s.id))}
                >
                  {t('snack.remove')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open ? (
        <>
          <BreakDays choose profile={profile} when={when} state={state} />
          <div className="mixer-acts">
            <button
              type="button"
              className="main"
              disabled={!state.value?.on.length}
              onClick={() =>
                void run(async () => {
                  await putOnDays(profile.id, state.value!);
                  state.setAnswer({});
                  setOpen(false);
                })
              }
            >
              {t('snack.confirm')}
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      ) : (
        when.has.length < when.days.length && (
          <div className="mixer-acts">
            <button type="button" onClick={() => setOpen(true)}>
              {t(coming.length > 0 ? 'when.more' : 'when.choose')}
            </button>
          </div>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
