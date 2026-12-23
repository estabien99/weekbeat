import { useTranslation } from 'react-i18next';
import { toIsoDate, type Profile } from '../../core/index.ts';
import { GameCard } from '../components/GameCard.tsx';
import { Settings } from './Settings.tsx';

/** Ich: progress (when the game is on), people, preferences, game, health and pause, data; places one tap away. */
export function Me({ profiles, active }: { profiles: Profile[]; active?: Profile }) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      {active && <GameCard profile={active} today={toIsoDate(new Date())} />}
      <Settings profiles={profiles} />
      <section className="card" aria-labelledby="me-more">
        <h3 id="me-more">{t('me.more')}</h3>
        <ul className="link-list">
          <li>
            <a href="#/uebungen">{t('exercises.title')}</a>
          </li>
          <li>
            <a href="#/orte">{t('nav.places')}</a>
          </li>
          <li>
            <a href="#/datenschutz">{t('privacy.link')}</a>
          </li>
          <li>
            <a href="#/impressum">{t('imprint.link')}</a>
          </li>
        </ul>
      </section>
    </div>
  );
}
