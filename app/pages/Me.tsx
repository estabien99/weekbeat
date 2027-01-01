import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { AudienceCard } from '../components/AudienceCard.tsx';
import { GameCard } from '../components/GameCard.tsx';
import { MovementCard } from '../components/MovementCard.tsx';
import { MeLinks } from '../components/MeLinks.tsx';
import { PlainProgress } from '../components/PlainProgress.tsx';
import { ME_HASH, SETTINGS_HASH } from '../mePages.ts';
import { isPlain } from '../plain.ts';

/**
 * Ich: progress (with the game or plain, and the week's movement, #220) and, one tap beside it, the settings by topic;
 * each has a page of its own (#190).
 */
export function Me({ profiles, active, settings }: { profiles: Profile[]; active?: Profile; settings: boolean }) {
  const { t } = useTranslation();
  const today = toIsoDate(new Date());
  return (
    <section aria-labelledby="me-title" className="stack">
      <div className="page-head">
        <h2 id="me-title">{t('nav.me')}</h2>
      </div>
      <nav className="segmented me-tabs" aria-label={t('me.tabs')}>
        <a href={ME_HASH} aria-current={settings ? undefined : 'page'}>
          {t('me.progress')}
        </a>
        <a href={SETTINGS_HASH} aria-current={settings ? 'page' : undefined}>
          {t('me.settings')}
        </a>
      </nav>
      {active &&
        (settings ? (
          <MeLinks profile={active} profiles={profiles} />
        ) : (
          <>
            {isPlain(active) ? (
              <PlainProgress profile={active} today={today} />
            ) : (
              <>
                <GameCard profile={active} today={today} />
                <AudienceCard profile={active} today={today} />
              </>
            )}
            <MovementCard profile={active} now={new Date()} />
          </>
        ))}
    </section>
  );
}
