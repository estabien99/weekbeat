import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { GameCard } from '../components/GameCard.tsx';
import { MeLinks } from '../components/MeLinks.tsx';

/** Ich: progress (when the game is on), then one row for each thing to set; each has a page of its own (#190). */
export function Me({ profiles, active }: { profiles: Profile[]; active?: Profile }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="me-title" className="stack">
      <div className="page-head">
        <h2 id="me-title">{t('nav.me')}</h2>
      </div>
      {active && <GameCard profile={active} today={toIsoDate(new Date())} />}
      <MeLinks profiles={profiles} />
    </section>
  );
}
