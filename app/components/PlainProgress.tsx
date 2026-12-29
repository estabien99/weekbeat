import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { weekHistory, type IsoDate, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { who } from '../person.ts';
import { WEEKS_HASH } from '../weeksPage.ts';
import { GoalFigures } from './GoalFigures.tsx';

/** "Dein Fortschritt" in the plain mode (#230): the week's goal, weeks in a row and the way to the last weeks, no points. */
export function PlainProgress({ profile, today }: { profile: Profile; today: IsoDate }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const data = useLiveQuery(async () => {
    const [logs, planned] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
    ]);
    return { logs, planned };
  }, [profile.id]);
  if (!data) return null;
  const history = weekHistory({ profile, ...data, catalogue: activityCatalogue, rules: knowledgeRules, today });
  const week = history.weeks.at(-1)!;
  return (
    <section className="card game" aria-labelledby="game-title">
      <h3 id="game-title">{t('game.title', who(profile))}</h3>
      {week.status === 'paused' ? (
        <p>{t('game.paused')}</p>
      ) : (
        week.status === 'met' && <p className="ok">{t('weeks.reached')}</p>
      )}
      <GoalFigures week={week} streak={history.streak} lang={lang} />
      <div className="actions">
        <a className="btn" href={WEEKS_HASH}>
          {t('weeks.link')}
        </a>
      </div>
    </section>
  );
}
