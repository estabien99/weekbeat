import { useTranslation } from 'react-i18next';
import type { Profile } from '../../core/index.ts';
import { Settings } from './Settings.tsx';

/** Ich: people, preferences, game, health and pause, data; places one tap away. */
export function Me({ profiles }: { profiles: Profile[] }) {
  const { t } = useTranslation();
  return (
    <div className="stack">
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
