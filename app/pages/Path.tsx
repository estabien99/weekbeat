import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { Crate } from '../components/Crate.tsx';
import { Mixer } from '../components/Mixer.tsx';

/**
 * "Entdecken" (#220, #230): everything here is optional and says so. The mixer shows what drives what, the crate below
 * it what else there is; progress lives under "Ich".
 */
export function Path({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const today = toIsoDate(new Date());
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      <Mixer profile={profile} today={today} />
      <Crate profile={profile} today={today} />
    </section>
  );
}
