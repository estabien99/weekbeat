import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { GameCard } from '../components/GameCard.tsx';
import { MovementCard } from '../components/MovementCard.tsx';
import { MeLinks } from '../components/MeLinks.tsx';
import { PlainProgress } from '../components/PlainProgress.tsx';
import { isPlain } from '../plain.ts';

/** Ich: progress (with the game or plain, and the week's movement, #220), then one row for each thing to set; each has a page of its own (#190). */
export function Me({ profiles, active }: { profiles: Profile[]; active?: Profile }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="me-title" className="stack">
      <div className="page-head">
        <h2 id="me-title">{t('nav.me')}</h2>
      </div>
      {active &&
        (isPlain(active) ? (
          <PlainProgress profile={active} today={toIsoDate(new Date())} />
        ) : (
          <GameCard profile={active} today={toIsoDate(new Date())} />
        ))}
      {active && <MovementCard profile={active} now={new Date()} />}
      <MeLinks profiles={profiles} />
    </section>
  );
}
