import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { seasonOf, trackAlbums, type Album, type Profile, type Song } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { seasonHash, seasonYears } from '../seasonMix.ts';
import { songName } from '../songName.ts';
import { TrackCover } from './ui/TrackRings.tsx';

/** Albums shown before "older" is asked for. */
const SHOWN = 2;

/** Past weeks as songs with a cover, one album per season (#138). Tapping one opens and plays it. */
export function TrackAlbums({
  profile,
  weekStart,
  selected,
  onPlay,
}: {
  profile: Profile;
  /** Monday of the running week; it becomes a song once it is over. */
  weekStart: string;
  /** Monday of the song on the disc, if one is. */
  selected?: string;
  onPlay: (song: Song) => void;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const albums = useLiveQuery(async () => {
    const [logs, planned, sets] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
    ]);
    return trackAlbums({ profileId: profile.id, weekStart, logs, planned, sets, catalogue: activityCatalogue });
  }, [profile.id, weekStart]);
  if (!albums) return null;

  const now = seasonOf(weekStart);
  // One song is already the whole mix, and a running season is not finished yet.
  const hasMix = (a: Album) => a.songs.length > 1 && !(a.season === now.season && a.year === now.year);
  return (
    <section className="card" aria-labelledby="track-albums">
      <h3 id="track-albums">{t('track.albumTitle')}</h3>
      <p className="muted">{albums.length === 0 ? t('track.albumEmpty') : t('track.albumText')}</p>
      {(all ? albums : albums.slice(0, SHOWN)).map((a) => (
        <div key={`${a.season}-${a.year}`} className="album">
          <h4>{t(`track.season.${a.season}`, { years: seasonYears(a) })}</h4>
          <ul className="covers">
            {a.songs.map((s) => {
              const name = songName(t, s);
              return (
                <li key={s.track.weekStart}>
                  <button
                    type="button"
                    className="cover"
                    aria-label={t('track.songLabel', { name, week: s.week })}
                    aria-pressed={selected === s.track.weekStart}
                    onClick={() => onPlay(s)}
                  >
                    <TrackCover notes={s.track.notes} />
                    <span>{name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {hasMix(a) && (
            <div className="actions">
              <a className="btn" href={seasonHash(a)}>
                {t('season.open')}
                <span className="sr-only">: {t(`track.season.${a.season}`, { years: seasonYears(a) })}</span>
              </a>
            </div>
          )}
        </div>
      ))}
      {!all && albums.length > SHOWN && (
        <div className="actions">
          <button type="button" className="ghost" onClick={() => setAll(true)}>
            {t('track.olderAlbums')}
          </button>
        </div>
      )}
    </section>
  );
}
