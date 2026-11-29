import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { gameEnabled, toIsoDate, type Profile } from '../../core/index.ts';
import { GameCard } from '../components/GameCard.tsx';
import { db } from '../db.ts';

/** Pfad (#60 shell): progress over the weeks. Paths and Übungsblöcke join it in #66. */
export function Path({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const household = useLiveQuery(() => db.households.get(profile.householdId), [profile.householdId]);
  if (household === undefined) return null;
  const on = gameEnabled(profile, household?.gameMode);
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      {on ? (
        <GameCard profile={profile} today={toIsoDate(new Date())} />
      ) : (
        <div className="card">
          <p>{t('path.gameOff')}</p>
          <div className="actions">
            <a className="btn" href="#/ich">
              {t('path.toMe')}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
