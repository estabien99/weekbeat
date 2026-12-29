import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { JourneyCard } from '../components/JourneyCard.tsx';
import { PathCard } from '../components/PathCard.tsx';
import { PathSuggestions } from '../components/PathSuggestions.tsx';
import { PracticeCard } from '../components/PracticeCard.tsx';
import { PATH_HASH } from '../pathPages.ts';
import { usePracticeData } from '../practiceData.ts';

export type PathPart = 'journey' | 'rhythm' | 'block';

/** The pages behind the Pfad: all journeys, the weekly rhythm (paths) and the Übungsblock. */
export function PathDetail({
  profile,
  part,
  startWith,
}: {
  profile: Profile;
  part: PathPart;
  /** The exercise, skill or routine to show first. */
  startWith?: string;
}) {
  const { t } = useTranslation();
  const today = toIsoDate(new Date());
  const data = usePracticeData(profile, today);
  // Opened from further down another page: start at the top. Braces: newer Chrome returns a promise from scrollTo,
  // which React would take for a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [part]);
  if (data === undefined) return null;
  return (
    <div className="stack">
      <p>
        <a href={PATH_HASH}>‹ {t('track.back')}</a>
      </p>
      {part === 'journey' ? (
        <JourneyCard profile={profile} today={today} startWith={startWith} />
      ) : part === 'block' ? (
        <PracticeCard profile={profile} data={data} today={today} startWith={startWith} />
      ) : (
        <>
          <div className="page-head">
            <h2>{t('path.rhythm.title')}</h2>
            <p className="muted">{t('path.rhythm.intro')}</p>
          </div>
          {!startWith && <PathSuggestions profile={profile} data={data} today={today} />}
          <PathCard profile={profile} data={data} today={today} startWith={startWith} />
        </>
      )}
    </div>
  );
}
