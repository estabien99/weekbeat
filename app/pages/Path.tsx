import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { gameEnabled, toIsoDate, type Profile } from '../../core/index.ts';
import { PathSuggestions } from '../components/PathSuggestions.tsx';
import { PathCard } from '../components/PathCard.tsx';
import { PracticeCard } from '../components/PracticeCard.tsx';
import { JourneyCard } from '../components/JourneyCard.tsx';
import { TrackCard } from '../components/TrackCard.tsx';
import { GameCard } from '../components/GameCard.tsx';
import { db } from '../db.ts';
import { usePracticeData } from '../practiceData.ts';

/** Pfad (#60 shell): progress over the weeks. Paths and Übungsblöcke join it in #66. */
export function Path({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const household = useLiveQuery(() => db.households.get(profile.householdId), [profile.householdId]);
  const today = toIsoDate(new Date());
  const data = usePracticeData(profile, today);
  if (household === undefined || data === undefined) return null;
  const on = gameEnabled(profile, household?.gameMode);
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      <TrackCard profile={profile} now={new Date()} />
      <JourneyCard profile={profile} today={today} />
      <PathSuggestions profile={profile} data={data} today={today} />
      <PathCard profile={profile} data={data} today={today} />
      <PracticeCard profile={profile} data={data} today={today} />
      {on ? (
        <GameCard profile={profile} today={today} />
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
