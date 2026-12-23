import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GENRES, setGenre, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { JourneyRecord } from '../components/ui/JourneyRecord.tsx';
import { db } from '../db.ts';
import { genreOf, useJourneySongs } from '../journeySongs.ts';
import { JOURNEY_HASH, PATH_HASH } from '../pathPages.ts';
import { playSong, songSeconds, type SongPlayback } from '../songSound.ts';
import { seedOf, type TrackPlayer } from '../trackSound.ts';

const clock = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * "Your song" (#139): a journey as music that grows with it, in the genre the person likes. Sound only after a tap;
 * the list of parts says the same in words.
 */
export function Song({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const today = toIsoDate(new Date());
  const id = useId();
  const songs = useJourneySongs(profile, today);
  const [chosen, setChosen] = useState<string>();
  const [bar, setBar] = useState<number>();
  const player = useRef<TrackPlayer | null>(null);
  const shown = songs?.find((s) => s.run.id === chosen) ?? songs?.[0];
  const genre = genreOf(profile);

  const playback: SongPlayback | undefined = shown && {
    genre,
    layers: shown.song.layers,
    bars: shown.song.bars,
    seed: seedOf(shown.progress.branch ? `${shown.journey.id}/${shown.progress.branch.id}` : shown.journey.id),
  };
  // The player asks for the newest state at every step, so a new genre is heard while it runs.
  const latest = useRef(playback);
  useEffect(() => {
    latest.current = playback;
  });

  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setBar(undefined);
  }, []);
  // No sound from a page nobody sees.
  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
      player.current = null;
    };
  }, [stop]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!songs) return null;
  const back = (
    <p>
      <a href={PATH_HASH}>‹ {t('track.back')}</a>
    </p>
  );
  if (!shown) {
    return (
      <section className="stack" aria-labelledby={`${id}-title`}>
        {back}
        <div className="card">
          <h2 id={`${id}-title`}>{t('song.title')}</h2>
          <p>{t('song.none')}</p>
          <div className="actions">
            <a className="btn" href={JOURNEY_HASH}>
              {t('journey.choose')}
            </a>
          </div>
        </div>
      </section>
    );
  }

  const { song, journey, progress } = shown;
  const playing = bar !== undefined;
  const start = (from: number) => {
    player.current = playSong(() => latest.current!, { from, onBar: setBar, onEnd: stop });
    setBar(from);
  };
  const now = playing ? song.bars[bar]?.part : undefined;
  const layerName = (i: number) => {
    const layer = song.layers[i];
    return layer === undefined ? '' : layer === 'solo' ? t('song.solo') : t(`track.instruments.${layer}.name`);
  };

  return (
    <section className="stack track song" aria-labelledby={`${id}-title`}>
      {back}
      <div className="hero">
        <div>
          <p className="eyebrow">{t('song.title')}</p>
          <h2 id={`${id}-title`}>{journey.name[lang]}</h2>
          <p className="meta">
            {[
              t(`song.genres.${genre}.name`),
              t('song.instruments', { count: song.unlocked }),
              ...(song.bars.length > 0 ? [clock(songSeconds(genre, song.bars.length))] : []),
            ].join(' · ')}
          </p>
        </div>
        <div className="disc">
          <JourneyRecord journey={journey} progress={progress} />
          {song.bars.length > 0 && (
            <button
              type="button"
              className="cta disc-play"
              aria-label={t(playing ? 'track.stop' : 'song.play')}
              onClick={playing ? stop : () => start(0)}
            >
              <svg width="30" height="30" aria-hidden="true">
                <path d={playing ? 'M7 4h6v22H7zM17 4h6v22h-6z' : 'M8 3l18 12L8 27z'} fill="currentColor" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {songs.length > 1 && (
        <div className="card">
          <p className="journey-area" id={`${id}-journeys`}>
            {t('song.journeys')}
          </p>
          <div className="journey-picks" role="group" aria-labelledby={`${id}-journeys`}>
            {songs.map((s) => (
              <button
                key={s.run.id}
                type="button"
                className="ghost"
                aria-pressed={s === shown}
                onClick={() => {
                  stop();
                  setChosen(s.run.id);
                }}
              >
                {s.journey.name[lang]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h3>{t('song.parts')}</h3>
        {song.parts.length === 0 ? (
          <p>{t('song.empty')}</p>
        ) : (
          <ol className="song-parts">
            {song.parts.map((p, i) => {
              const done = p.step.state === 'done';
              const added = done ? layerName(p.index) : '';
              return (
                <li key={p.step.step.id}>
                  <button
                    type="button"
                    className="ghost"
                    aria-current={i === now ? 'true' : undefined}
                    onClick={() => start(p.from)}
                  >
                    <span className="song-layers" aria-hidden="true">
                      {song.layers.slice(0, song.bars[p.from]!.layers).map((l) => (
                        <span key={l} className={l} />
                      ))}
                    </span>
                    <span>
                      <span className="sr-only">{t('song.playFrom')} </span>
                      <strong>{exerciseLibrary.find((e) => e.id === p.step.step.exerciseId)?.name[lang]}</strong>
                      <span className="muted small">
                        {[
                          !done ? t('song.growing') : added && t('song.adds', { name: added }),
                          p.step.known ? t('song.known') : p.days > 0 && t('song.days', { count: p.days }),
                          p.quiet && t('song.quiet'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="muted small">{clock(songSeconds(genre, p.bars))}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="card">
        <fieldset className="genres">
          <legend>{t('song.genre')}</legend>
          {GENRES.map((g) => (
            <label key={g}>
              <input
                type="radio"
                name={`${id}-genre`}
                checked={g === genre}
                onChange={() => void setGenre(db, profile.id, g)}
              />
              <span>
                <strong>{t(`song.genres.${g}.name`)}</strong>
                <span className="muted small">{t(`song.genres.${g}.text`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="card">
        <h3>{t('song.howTitle')}</h3>
        <ul>
          <li>{t('song.howStep')}</li>
          <li>{t('song.howDay')}</li>
          <li>{t('song.howBreak')}</li>
        </ul>
      </div>
    </section>
  );
}
