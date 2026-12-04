import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Lang, WeatherLocation } from '../../core/index.ts';
import { ATTRIBUTION, OPEN_METEO_ID, openMeteo, searchPlaces } from '../../connectors/open-meteo/openMeteo.ts';
import { db } from '../db.ts';
import { disableWeather, enableWeather } from '../weather.ts';

/**
 * Settings → weather (#118). Off until the person searches a town and picks it; before the search the card says
 * which host gets what (the connector's `permissions`). Nothing is sent before the person presses "Suchen".
 */
export function WeatherCard() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  // null when weather is off; undefined only while loading.
  const state = useLiveQuery(async () => (await db.connectors.get(OPEN_METEO_ID)) ?? null, []);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [changing, setChanging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const location = state?.location;
  const searching = !location || changing;

  const search = async (e: FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    if (query.trim().length < 2) {
      setError(t('weather.tooShort'));
      return;
    }
    setBusy(true);
    try {
      setResults(await searchPlaces(query, lang));
    } catch {
      setResults(null);
      setError(t('weather.searchFailed'));
    } finally {
      setBusy(false);
    }
  };
  const pick = async (l: WeatherLocation) => {
    await enableWeather(l, new Date());
    setResults(null);
    setQuery('');
    setChanging(false);
    setMessage(t('weather.saved', { place: l.name }));
  };
  const turnOff = async () => {
    await disableWeather();
    setChanging(false);
    setMessage(t('weather.off'));
    input.current?.focus();
  };

  if (state === undefined) return null;
  return (
    <div className="card weather-card">
      <h3>{t('weather.title')}</h3>
      <p>{t('weather.intro')}</p>
      {location && (
        <p>
          <strong>{t('weather.place')}</strong> {location.name}
        </p>
      )}
      <details className="weather-sends">
        <summary>{t('weather.sendsTitle')}</summary>
        <ul>
          {openMeteo.permissions.map((p) => (
            <li key={p.host}>
              <code>{p.host}</code>: {p.sends[lang]}
            </li>
          ))}
        </ul>
        <p className="muted small">{t('weather.sendsMore')}</p>
      </details>
      {searching ? (
        <form className="stack" onSubmit={(e) => void search(e)}>
          <div className="field">
            <label htmlFor={`${id}-town`}>{t('weather.town')}</label>
            <p className="muted small" id={`${id}-hint`}>
              {t('weather.townHint')}
            </p>
            <div className="row">
              <input
                id={`${id}-town`}
                ref={input}
                value={query}
                autoComplete="off"
                aria-describedby={`${id}-hint`}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="submit" disabled={busy}>
                {t('weather.search')}
              </button>
              {changing && (
                <button type="button" className="ghost" onClick={() => setChanging(false)}>
                  {t('weather.cancel')}
                </button>
              )}
            </div>
          </div>
          {results && (
            <div role="group" aria-label={t('weather.results')}>
              {results.length === 0 ? (
                <p className="muted">{t('weather.noResults')}</p>
              ) : (
                <ul className="weather-results">
                  {results.map((r) => (
                    <li key={`${r.name}|${r.latitude}|${r.longitude}`}>
                      <button type="button" className="ghost" onClick={() => void pick(r)}>
                        {r.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>
      ) : (
        <div className="actions">
          <button type="button" className="ghost" onClick={() => setChanging(true)}>
            {t('weather.change')}
          </button>
          <button type="button" className="ghost" onClick={() => void turnOff()}>
            {t('weather.turnOff')}
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      <p className="muted small">
        <a href={ATTRIBUTION.href} target="_blank" rel="noopener noreferrer">
          {ATTRIBUTION.text[lang]}
        </a>{' '}
        · {t('weather.licence')}
      </p>
    </div>
  );
}
