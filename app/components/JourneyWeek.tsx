import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  blockActive,
  WORKOUT_TEMPLATES,
  getAvailability,
  windowsOfWeek,
  isoWeekday,
  planSnacks,
  practiceUsable,
  removeSnack,
  toIsoDate,
  weekOf,
  type Exercise,
  type Id,
  type IsoDate,
  type Lang,
  type PracticeBlock,
  type Profile,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { BLOCK_HASH, blockHash } from '../pathPages.ts';
import { SessionEditor } from './SessionEditor.tsx';

/** The built-in workout with the largest share of slots for what the exercise works. */
function workoutFor(exercise: Exercise): Id | undefined {
  const share = (slots: readonly string[]) =>
    slots.filter((s) => (exercise.primary as readonly string[]).includes(s)).length / slots.length;
  return WORKOUT_TEMPLATES.filter((t) => !t.byChoice).sort((a, b) => share(b.slots) - share(a.slots))[0]?.id;
}

/**
 * Puts a journey's step into this week (#139): exercise snacks on days the person ticks and, if they like, one full
 * workout; a repetition exercise can also become an Übungsblock. Two days are ticked as a start; nothing is saved before the person confirms.
 */
export function JourneyWeek({
  profile,
  today,
  exercise,
  journeyId,
  blocks,
}: {
  profile: Profile;
  today: IsoDate;
  exercise: Exercise;
  journeyId: Id;
  blocks: readonly PracticeBlock[];
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [open, setOpen] = useState<'snacks' | 'workout' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const days = weekOf(new Date(`${today}T12:00`))
    .map(toIsoDate)
    .filter((d) => d >= today);
  const lastDay = days.at(-1)!;
  const snacks = useLiveQuery(
    async () =>
      (await db.plannedSnacks.where('profileId').equals(profile.id).toArray())
        .filter((s) => s.exerciseId === exercise.id && s.on >= today && s.on <= lastDay)
        .sort((a, b) => a.on.localeCompare(b.on)),
    [profile.id, exercise.id, today, lastDay],
  );
  const availability = useLiveQuery(() => getAvailability(db, profile.id), [profile.id]);
  const [ticked, setTicked] = useState<ReadonlySet<IsoDate>>(new Set());
  if (snacks === undefined) return null;

  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'short' });
  const dayName = (iso: IsoDate) => dayFmt.format(new Date(`${iso}T12:00`));
  const running = blocks.some((b) => b.profileId === profile.id && blockActive(b, today));
  const free = days.filter((d) => !snacks.some((s) => s.on === d));
  const openSnacks = () => {
    setMessage('');
    setError('');
    // Two days with one between them where the week still has room.
    setTicked(new Set([free[0], free[2] ?? free[1]].filter((d) => d !== undefined)));
    setOpen('snacks');
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (ticked.size === 0) {
      setError(t('snack.pickDay'));
      return;
    }
    try {
      await planSnacks(
        db,
        profile.id,
        [...ticked].map((on) => ({ exerciseId: exercise.id, on, journeyId })),
      );
      setOpen(null);
      setError('');
      setMessage(t('snack.planned', { count: ticked.size }));
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };

  return (
    <div className="journey-week">
      <h5>{t('snack.weekTitle')}</h5>
      <p className="muted">{t('snack.weekIntro')}</p>
      {snacks.length > 0 && (
        <ul className="snack-days">
          {snacks.map((s) => (
            <li key={s.id}>
              <span>{t('snack.on', { day: dayName(s.on) })}</span>{' '}
              <button
                type="button"
                className="link"
                aria-label={t('snack.removeLabel', { day: dayName(s.on) })}
                onClick={() => {
                  setMessage('');
                  void removeSnack(db, s.id);
                }}
              >
                {t('snack.remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open === 'snacks' ? (
        <form onSubmit={(e) => void save(e)}>
          <fieldset className="choices">
            <legend>{t('snack.which')}</legend>
            {free.map((d) => (
              <label key={d} className="choice">
                <input
                  type="checkbox"
                  checked={ticked.has(d)}
                  onChange={(e) => {
                    const next = new Set(ticked);
                    if (e.target.checked) next.add(d);
                    else next.delete(d);
                    setTicked(next);
                    setError('');
                  }}
                />
                <span>{dayName(d)}</span>
              </label>
            ))}
          </fieldset>
          <p className="muted small">{t('snack.what')}</p>
          <div className="actions">
            <button type="submit">{t('snack.confirm')}</button>
            <button type="button" className="ghost" onClick={() => setOpen(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : open === 'workout' ? (
        <SessionEditor
          profile={profile}
          days={days}
          day={days[1] ?? today}
          defaultTime={
            windowsOfWeek(
              profile,
              availability?.windows ?? [],
              toIsoDate(weekOf(new Date(`${days[1] ?? today}T12:00`))[0]!),
            ).find((w) => w.day === isoWeekday(new Date(`${days[1] ?? today}T12:00`)))?.from ?? '18:00'
          }
          workoutId={workoutFor(exercise)}
          startWith={exercise}
          onCancel={() => setOpen(null)}
          onDone={(text) => {
            setOpen(null);
            setMessage(text);
          }}
        />
      ) : (
        <div className="actions">
          {free.length > 0 && (
            <button type="button" className="ghost" onClick={openSnacks}>
              {t('snack.plan')}
            </button>
          )}
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setMessage('');
              setOpen('workout');
            }}
          >
            {t('snack.workout')}
          </button>
          {running ? (
            <a className="btn" href={BLOCK_HASH}>
              {t('practice.toRunning')}
            </a>
          ) : (
            practiceUsable(exercise, knowledgeRules) && (
              <a className="btn" href={blockHash(exercise.id)}>
                {t('practice.start')}
              </a>
            )
          )}
        </div>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      <p role="alert" className="error">
        {error}
      </p>
    </div>
  );
}
