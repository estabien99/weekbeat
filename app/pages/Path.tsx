import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { Crate } from '../components/Crate.tsx';
import { Mixer } from '../components/Mixer.tsx';

/**
 * "Entdecken" (#220, #230): everything here is optional and says so. The mixer shows what drives what, the crate below
 * it what else there is; progress lives under "Ich".
 */
export function Path({ profile, startWith }: { profile: Profile; startWith?: string }) {
  const { t } = useTranslation();
  /** The pad the crate just put onto the mixer, or the one a link asks for. */
  const [landed, setLanded] = useState(startWith ? { pad: startWith } : undefined);
  const today = toIsoDate(new Date());
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      <Mixer profile={profile} today={today} landed={landed} />
      <Crate profile={profile} today={today} onPlugged={(pad) => setLanded({ pad })} />
    </section>
  );
}
