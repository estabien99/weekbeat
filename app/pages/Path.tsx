import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { JourneyNow } from '../components/JourneyNow.tsx';
import { PathLinks } from '../components/PathLinks.tsx';
import { usePracticeData } from '../practiceData.ts';

/**
 * "Entdecken" (#220): everything here is optional and says so. The exercise to learn comes first, then the other ways
 * in; progress lives under "Ich".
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
