import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  completeSession,
  healthHold,
  isoWeek,
  toIsoDate,
  weekOf,
  type Lang,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { ProgressRing } from '../components/ui/ProgressRing.tsx';
import { SessionCard } from '../components/ui/SessionCard.tsx';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { useDateText } from '../useDateText.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const COUNTED = new Set<PlannedSession['status']>(['accepted', 'done']);

/**
 * Heute (#60 shell, finished in #62): today's saved sessions as big cards and how much of this week's plan is
 * done. Only what the person accepted is shown; planning stays in the week view.
 */
export function Today({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const locale = localeOf(lang);
  const now = new Date();
  const nowIso = `${toIsoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const today = toIsoDate(now);
  const days = weekOf(now);
  const weekStart = toIsoDate(days[0]!);
  const weekEnd = toIsoDate(addDays(days[6]!, 1));
  const { week } = isoWeek(days[0]!);
  const dateText = useDateText();

  const sessions = useLiveQuery(
    () =>
      db.plannedSessions.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const places = useLiveQuery(() => db.places.toArray(), []);
  if (sessions === undefined) return null;

  const planned = sessions.filter((s) => COUNTED.has(s.status));
  const todays = planned.filter((s) => s.start.startsWith(today)).sort((a, b) => a.start.localeCompare(b.start));
  const done = planned.filter((s) => s.status === 'done').length;
  const held = healthHold(profile);
  const pausedUntil = profile.pausedUntil && profile.pausedUntil >= today ? profile.pausedUntil : undefined;
  const activityName = (id: string) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id;
  const placeName = (id?: string) => places?.find((p) => p.id === id)?.name;
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section aria-labelledby="today-title" className="stack">
      <div className="page-head">
        <p className="eyebrow">{dayFmt.format(now)}</p>
        <h2 id="today-title">{t('today.hello', { name: profile.name })}</h2>
      </div>

      {(held || pausedUntil) && (
        <p className="card pause-banner">
          {held ? t('health.banner.held') : t('health.banner.paused', { date: dateText(pausedUntil!) })}
        </p>
      )}

      {todays.length === 0 ? (
        <div className="card">
          <p>{t('today.nothing')}</p>
          <div className="actions">
            <a className="btn" href="#/woche">
              {t('today.toWeek')}
            </a>
          </div>
        </div>
      ) : (
        todays.map((s) => {
          const name = activityName(s.activityTypeId);
          const place = placeName(s.placeId);
          const due = s.start <= nowIso;
          return (
            <SessionCard
              key={s.id}
              id={`today-${s.id}`}
              eyebrow={t('today.at', { time: s.start.slice(11, 16) })}
              title={name}
              meta={[t('today.minutes', { count: s.durationMin }), place].filter(Boolean).join(' · ')}
              why={s.why[lang]}
            >
              {s.status === 'done' ? (
                <p className="ok">{t('plan.statusDone')}</p>
              ) : due ? (
                <button
                  type="button"
                  className="cta"
                  aria-label={t('today.doneLabel', { activity: name })}
                  onClick={() => void completeSession(db, s.id)}
                >
                  {t('plan.done')}
                </button>
              ) : (
                <a className="btn cta" href="#/woche">
                  {t('today.inWeek')}
                </a>
              )}
            </SessionCard>
          );
        })
      )}

      <div className="card progress-card">
        <ProgressRing value={done} max={planned.length} label={t('today.weekDone', { done, total: planned.length })} />
        <div>
          <strong>
            {planned.length > 0 ? t('today.weekDone', { done, total: planned.length }) : t('today.weekNone')}
          </strong>
          <span className="muted">{t('today.weekDetail', { week })}</span>
        </div>
      </div>
    </section>
  );
}
