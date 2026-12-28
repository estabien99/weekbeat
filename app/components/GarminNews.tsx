import { useTranslation } from 'react-i18next';
import type { ConnectorState, Profile } from '../../core/index.ts';
import { autoSyncGarmin, garminNews, setAutoSync } from '../garmin.ts';
import { meHash } from '../mePages.ts';
import { who } from '../person.ts';

/** Heute: older connections may fetch by themselves from now on, and one whose access is gone says so (#230). */
export function GarminNews({ profile, state }: { profile: Profile; state: ConnectorState | undefined }) {
  const { t } = useTranslation();
  const news = garminNews(state);
  if (!news) return null;
  const answer = async (auto: boolean) => {
    await setAutoSync(profile.id, auto, new Date());
    if (auto) await autoSyncGarmin(new Date());
  };
  return (
    <section className="card" aria-labelledby="garmin-news">
      <h3 id="garmin-news">{t(`garmin.news.${news}Title`)}</h3>
      <p>{t(`garmin.news.${news}`, { ...who(profile) })}</p>
      <div className="actions">
        {news === 'offer' ? (
          <>
            <button type="button" className="cta" onClick={() => void answer(true)}>
              {t('garmin.news.yes')}
            </button>
            <button type="button" className="ghost" onClick={() => void answer(false)}>
              {t('garmin.news.no')}
            </button>
          </>
        ) : (
          <a className="btn" href={meHash('connect')}>
            {t('garmin.news.again')}
          </a>
        )}
      </div>
    </section>
  );
}
