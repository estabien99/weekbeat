import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { JourneyNow } from '../components/JourneyNow.tsx';
import { PathLinks } from '../components/PathLinks.tsx';
import { usePracticeData } from '../practiceData.ts';

/**
 * Pfad: a short overview (owner decision 23.12.2026). The journey in focus comes first, then the weekly rhythm that
 * carries it; the map, the Übungsblock and the track have pages of their own, progress lives under "Ich".
 */
export function Path({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const today = toIsoDate(new Date());
  const data = usePracticeData(profile, today);
  if (data === undefined) return null;
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      <JourneyNow profile={profile} today={today} />
      <PathLinks profile={profile} data={data} today={today} />
    </section>
  );
}
