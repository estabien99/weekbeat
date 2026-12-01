import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MICRO_MINUTES,
  ValidationError,
  activeEnrollment,
  logMicro,
  pathById,
  pathProgress,
  removeLog,
  routinesFor,
  type Id,
  type Lang,
  type LoggedActivity,
  type Profile,
} from '../../core/index.ts';
import { db } from '../db.ts';
import { pathInputFor, usePathWorld } from '../practiceData.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const nowIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const MINUTES = Array.from({ length: MICRO_MINUTES.max - MICRO_MINUTES.min + 1 }, (_, i) => MICRO_MINUTES.min + i);

/**
 * Mikro card on Heute (#107): one or two short, office-friendly breaks for today; one tap logs a micro session.
 * The planner never places them, there are no reminders (0.3) and no daily streak: today's breaks are only listed.
 */
export function MicroCard({ profile, today, logs }: { profile: Profile; today: string; logs: LoggedActivity[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const minutesId = useId();
  const [minutes, setMinutes] = useState<number>(MICRO_MINUTES.min);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [lastId, setLastId] = useState<Id | null>(null);
  const microPath = useLiveQuery(async () => {
    const all = await db.pathEnrollments.where('profileId').equals(profile.id).toArray();
    const e = activeEnrollment(all, profile.id, (id) => pathById(id)?.kind, 'micro');
    return e ? (pathById(e.pathId) ?? null) : null;
  }, [profile.id]);
  const world = usePathWorld(profile);
  if (microPath === undefined || world === undefined) return null;

  // The micro path's current step and this week's progress, derived like on the Pfad page (co-op included).
  const enrollment = microPath
    ? world.enrollments.find((e) => e.profileId === profile.id && !e.endedOn && e.pathId === microPath.id)
    : undefined;
  const progress = enrollment ? pathProgress(pathInputFor(world, profile, enrollment, microPath!, today)) : undefined;
  const step = progress?.current !== undefined ? progress.steps[progress.current] : undefined;

  const pathActivities = (microPath?.steps ?? []).flatMap((s) =>
    s.goal.kind === 'micro' ? (s.goal.activityIds ?? []) : [],
  );
  const routines = routinesFor(today, pathActivities);
  const todays = logs.filter((l) => l.micro && l.start.startsWith(today));

  const log = async (routineId: Id, name: string) => {
    setError('');
    setMessage('');
    try {
      const id = await logMicro(db, { profileId: profile.id, routineId, at: nowIso(), minutes });
      setLastId(id);
      setMessage(t('micro.logged', { name, count: minutes }));
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };
  const undo = async () => {
    if (!lastId) return;
    await removeLog(db, lastId);
    setLastId(null);
    setMessage(t('micro.undone'));
  };

  return (
    <section className="card stack micro-card" aria-labelledby="micro-title">
      <p className="eyebrow">{t('micro.eyebrow')}</p>
      <h3 id="micro-title">{t('micro.title')}</h3>
      <p className="muted">{t('micro.intro')}</p>
      {microPath && (
        <div className="subcard micro-path">
          <p>
            <strong>{microPath.name[lang]}</strong>
            {step && <span> · {step.step.title[lang]}</span>}
          </p>
          {step?.thisWeek && <p className="muted small">{t('path.thisWeek', step.thisWeek)}</p>}
          {progress?.finished && <p className="ok small">{t('path.finished')}</p>}
        </div>
      )}
      <div className="field">
        <label htmlFor={minutesId}>{t('micro.minutes')}</label>
        <select id={minutesId} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {t('today.minutes', { count: m })}
            </option>
          ))}
        </select>
      </div>
      <ul className="micro-routines">
        {routines.map((r) => (
          <li key={r.id}>
            <button type="button" className="ghost micro-routine" onClick={() => void log(r.id, r.name[lang])}>
              <strong>{r.name[lang]}</strong>
              <span className="muted small">{r.how[lang]}</span>
            </button>
          </li>
        ))}
      </ul>
      {todays.length > 0 && <p className="muted small">{t('micro.today', { count: todays.length })}</p>}
      {microPath === null && (
        <p className="muted small">
          {t('micro.noPath')} <a href="#/pfad">{t('micro.choosePath')}</a>
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      {lastId && (
        <div className="actions">
          <button type="button" className="ghost" onClick={() => void undo()}>
            {t('practice.undo')}
          </button>
        </div>
      )}
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
