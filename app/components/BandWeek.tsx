import { useTranslation } from 'react-i18next';
import { bandWeek, type Lang, type LoggedActivity, type PlannedSession, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { goalTitle } from '../band.ts';
import { kmText } from '../distance.ts';
import { meHash } from '../mePages.ts';

/** This week for each member of the band (#210): done, planned and the goal. Nothing with one goal for the week. */
export function BandWeek({
  profile,
  week,
  logs,
  sessions,
}: {
  profile: Profile;
  week: { start: string; end: string };
  logs: readonly LoggedActivity[];
  sessions: readonly PlannedSession[];
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const parts = bandWeek(profile, week, logs, sessions, activityCatalogue);
  if (parts.length === 0) return null;
  return (
    <section className="card" aria-labelledby="band-week">
      <h3 id="band-week">{t('band.title')}</h3>
      <ul className="band-week">
        {parts.map(({ goal, done, planned }, i) => {
          const name = goalTitle(t, lang, goal) ?? t('band.wholeWeek');
          return (
            <li key={i}>
              <span>
                <strong>{name}</strong>
                {goal.lead && <span className="muted small"> · {t('band.leads')}</span>}
              </span>
              <span>
                {t(`band.progress.${goal.kind}`, { done: kmText(done, lang), target: goal.target, count: goal.target })}
                {planned > 0 && (
                  <span className="muted small"> · {t('band.planned', { amount: kmText(planned, lang) })}</span>
                )}
              </span>
              <progress max={goal.target} value={Math.min(done, goal.target)} aria-label={name} />
            </li>
          );
        })}
      </ul>
      <p className="small">
        <a href={meHash('mix')}>{t('band.change')}</a>
      </p>
    </section>
  );
}
