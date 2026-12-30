import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { OPERATOR } from '../legal.ts';

/** Primary source for what the host logs (docs "What is GitHub Pages?", section "Data collection"). */
const GITHUB_PAGES_DATA =
  'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection';
const GITHUB_PRIVACY = 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement';

/** Open-Meteo's own terms and privacy notice (read 04.12.2026, #118). */
const OPEN_METEO_TERMS = 'https://open-meteo.com/en/terms';

/** intervals.icu's own privacy policy and API terms (read 09.12.2026, #128). */
const INTERVALS_PRIVACY = 'https://www.intervals.icu/privacy-policy/';

const GOOGLE_PRIVACY = 'https://policies.google.com/privacy';

const SECTIONS = [
  'controller',
  'device',
  'none',
  'host',
  'control',
  'rights',
  'connectors',
  'weather',
  'calendar',
  'invite',
  'garmin',
  'homeAssistant',
  'google',
] as const;

export function Privacy() {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);

  // Moves focus to the page heading so screen readers start here after the link in the footer.
  useEffect(() => heading.current?.focus(), []);

  return (
    <article className="card privacy">
      <h2 ref={heading} tabIndex={-1}>
        {t('privacy.title')}
      </h2>
      <p>{t('privacy.intro')}</p>
      {SECTIONS.map((s) => (
        <section key={s} aria-labelledby={`privacy-${s}`}>
          <h3 id={`privacy-${s}`}>{t(`privacy.${s}.title`)}</h3>
          <p>{t(`privacy.${s}.text`)}</p>
          {s === 'controller' && (
            <p>
              {OPERATOR.name}, {OPERATOR.street}, {OPERATOR.city}
              <br />
              <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> · <a href="#/impressum">{t('imprint.title')}</a>
            </p>
          )}
          {s === 'host' && (
            <ul className="links">
              <li>
                <a href={GITHUB_PAGES_DATA} target="_blank" rel="noopener noreferrer">
                  {t('privacy.host.docs')}
                </a>
              </li>
              <li>
                <a href={GITHUB_PRIVACY} target="_blank" rel="noopener noreferrer">
                  {t('privacy.host.statement')}
                </a>
              </li>
            </ul>
          )}
          {s === 'weather' && (
            <ul className="links">
              <li>
                <a href={OPEN_METEO_TERMS} target="_blank" rel="noopener noreferrer">
                  {t('privacy.weather.terms')}
                </a>
              </li>
            </ul>
          )}
          {s === 'garmin' && (
            <ul className="links">
              <li>
                <a href={INTERVALS_PRIVACY} target="_blank" rel="noopener noreferrer">
                  {t('privacy.garmin.policy')}
                </a>
              </li>
            </ul>
          )}
          {s === 'google' && (
            <ul className="links">
              <li>
                <a href={GOOGLE_PRIVACY} target="_blank" rel="noopener noreferrer">
                  {t('privacy.google.policy')}
                </a>
              </li>
            </ul>
          )}
        </section>
      ))}
      <p className="muted small">{t('privacy.updated')}</p>
      <a className="button" href="#/">
        {t('privacy.back')}
      </a>
    </article>
  );
}
