import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  mergedSessions,
  skipPatterns,
  skipText,
  toIsoDate,
  weekOf,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { restingCheck } from '../resting.ts';
import { sessionName } from '../sessionName.ts';

/**
 * Sundays: a short look back at the week that ends today. Facts only: what was done, the week before for
 * comparison, what was planned and not done, and what kept falling through on the same weekday (the next proposal
 * plans that differently and says so). No score, no blame; the game card already shows the goal.
 */
export function WeekReview({ profile, now, paused }: { profile: Profile; now: Date; paused: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const days = weekOf(now);
  const from = toIsoDate(days[0]!);
  const to = toIsoDate(new Date(days[6]!.getFullYear(), days[6]!.getMonth(), days[6]!.getDate() + 1));
  const before = toIsoDate(new Date(days[0]!.getFullYear(), days[0]!.getMonth(), days[0]!.getDate() - 7));
  const data = useLiveQuery(async () => {
    const [logs, sessions, earlierLogs, earlierSessions, all, allLogs] = await Promise.all([
      db.loggedActivities.where('[profileId+start]').between([profile.id, from], [profile.id, to]).toArray(),
      db.plannedSessions.where('[profileId+start]').between([profile.id, from], [profile.id, to]).toArray(),
      db.loggedActivities.where('[profileId+start]').between([profile.id, before], [profile.id, from]).toArray(),
      db.plannedSessions.where('[profileId+start]').between([profile.id, before], [profile.id, from]).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
    ]);
    return {
      done: mergedSessions(logs, sessions),
      sessions,
      weekBefore: mergedSessions(earlierLogs, earlierSessions).length,
      // Patterns the next week's proposal reacts to: the four weeks up to and including this one.
      skips: skipPatterns(all, profile, to, allLogs, activityCatalogue),
    };
  }, [profile, from, to, before]);
  if (!data) return null;
  const rests = restingCheck(profile, toIsoDate(now));
  const missed = data.sessions.filter((s) => s.status === 'missed');
  const open = data.sessions.filter((s) => s.status === 'accepted' && !rests(s));
  const unplanned = data.done.filter((m) => !m.logs.some((l) => l.plannedSessionId)).length;
  return (
    <section className="card review" aria-labelledby="review-title">
      <h3 id="review-title">{t('review.title')}</h3>
      {paused && <p>{t('review.paused')}</p>}
      <p>{t('review.done', { count: data.done.length })}</p>
      {unplanned > 0 && <p className="muted">{t('review.unplanned', { count: unplanned })}</p>}
      <p className="muted">{t('review.weekBefore', { count: data.weekBefore })}</p>
      {(missed.length > 0 || open.length > 0) && (
        <p className="muted">
          {t('review.notDone', { list: [...missed, ...open].map((s) => sessionName(s, lang)).join(', ') })}
        </p>
      )}
      {data.skips.length > 0 && (
        <>
          <ul>
            {data.skips.map((p) => (
              <li key={`${p.day}-${p.activityTypeId}`}>{skipText(p, activityCatalogue)[lang]}</li>
            ))}
          </ul>
          <p className="muted">{t('review.skipsNext')}</p>
        </>
      )}
      <p className="muted small">{t('review.hint')}</p>
    </section>
  );
}
