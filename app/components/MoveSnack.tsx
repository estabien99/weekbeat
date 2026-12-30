import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isPaused, moveSnack, removeSnack, type Lang, type PlannedSnack, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localeOf } from '../format.ts';
import { snackName } from '../snackName.ts';
import { nextDays } from '../whenDays.ts';

/** Another day for a short exercise or break (#332): the coming days to tap, or not this time. */
export function MoveSnack({ profile, snack, today }: { profile: Profile; snack: PlannedSnack; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const title = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open]);
  const same = useLiveQuery(
    async () =>
      (await db.plannedSnacks.where('profileId').equals(profile.id).toArray())
        .filter((s) => s.exerciseId === snack.exerciseId && s.routineId === snack.routineId)
        .map((s) => s.on),
    [profile.id, snack.exerciseId, snack.routineId],
  );
  const name = snackName(snack, lang);
  if (!open)
    return (
      <button
        type="button"
        className="ghost"
        ref={opener}
        aria-label={`${t('snack.move')}: ${name}`}
        onClick={() => setOpen(true)}
      >
        {t('snack.move')}
      </button>
    );
  const [, tomorrow] = nextDays(today);
  const weekday = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const days = nextDays(today).filter((d) => !same?.includes(d) && !isPaused(profile, d));
  const run = (act: Promise<void>) => act.catch((e: unknown) => setError(errorText(t, e)));
  return (
    <div className="move-snack" role="group" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} ref={title} tabIndex={-1}>
        <strong>{t('snack.moveTo')}</strong>
      </p>
      <div className="actions">
        {days.map((d) => (
          <button key={d} type="button" className="ghost" onClick={() => void run(moveSnack(db, snack.id, d))}>
            {d === today
              ? t('week.today')
              : d === tomorrow
                ? t('snack.tomorrow')
                : weekday.format(new Date(`${d}T12:00`))}
          </button>
        ))}
        <button type="button" className="ghost" onClick={() => void run(removeSnack(db, snack.id))}>
          {t('snack.skip')}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        >
          {t('common.cancel')}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
