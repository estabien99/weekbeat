import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { AimLine } from '../components/AimLine.tsx';
import { Desk } from '../components/Desk.tsx';
import { recordIdOf } from '../weekNews.ts';

/**
 * "Entdecken" (#220, #230, #282): the person's own goal, the week that leads there and what plays in it, with a crate
 * of what else there is. Everything here is optional and says so; progress lives under "Ich".
 */
export function Path({ profile, startWith }: { profile: Profile; startWith?: string }) {
  const { t } = useTranslation();
  const record = recordIdOf(startWith);
  return (
    <section aria-labelledby="path-title" className="stack">
      <div className="page-head">
        <h2 id="path-title">{t('path.title')}</h2>
        <p className="muted">{t('path.intro')}</p>
      </div>
      <AimLine profile={profile} />
      <Desk
        profile={profile}
        today={toIsoDate(new Date())}
        startWith={record ? undefined : startWith}
        record={record}
      />
    </section>
  );
}
