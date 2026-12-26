import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, MixWeek, Profile, TrackNote } from '../../core/index.ts';
import { SharedDays } from '../components/SharedDays.tsx';
import { TrackCover } from '../components/ui/TrackRings.tsx';
import { clock } from '../journeySongs.ts';
import { mixSeconds, playSeason, seasonYears, useSeasonMix, type SeasonId } from '../seasonMix.ts';
import { sessionName } from '../sessionName.ts';
import { songName } from '../songName.ts';
import { TRACK_HASH, mondayIso } from '../trackData.ts';
import type { TrackPlayer } from '../trackSound.ts';

/**
 * A finished season as one long mix (#207): its weeks play one after the other, each with what everyone did. By name,
 * never by number: this is a story of the household, not a table. Without sound the buttons turn the pages.
 */
export function SeasonMix({ profile, season }: { profile: Profile; season?: SeasonId }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const mix = useSeasonMix(profile, season, mondayIso(new Date()));
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useRef<TrackPlayer | null>(null);
  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  }, []);
  // As on the track: no sound from a page nobody sees.
  useEffect(() => {
    window.scrollTo(0, 0);
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
      player.current = null;
    };
  }, [stop]);
  if (!mix) return null;
  const { weeks, partners } = mix;
  const back = (
    <p>
      <a href={TRACK_HASH}>‹ {t('season.back')}</a>
    </p>
  );
  const shown = weeks[current];
  if (!season || !shown) {
    return (
      <section className="stack" aria-labelledby="season-title">
        {back}
        <div className="card">
          <h2 id="season-title">{t('season.title')}</h2>
          <p>{t('season.notYet')}</p>
        </div>
      </section>
    );
  }

  const play = (from: number) => {
    setCurrent(from);
    setPlaying(true);
    player.current = playSeason(weeks, { profileId: profile.id, from, onWeek: setCurrent, onEnd: stop });
  };
  const go = (i: number) => (playing ? play(i) : setCurrent(i));
  const last = weeks.length - 1;
  const nameOf = (n: TrackNote) =>
    n.kind === 'session' ? sessionName({ ...n.planned, activityTypeId: n.activityTypeId! }, lang) : t('season.small');
  const story = (w: MixWeek) => (
    <>
      {[profile, ...partners].map((p) => {
        const names = [...new Set(w.track.notes.filter((n) => n.profileId === p.id).map(nameOf))];
        if (names.length === 0) return null;
        return (
          <p key={p.id}>
            <strong>{p.id === profile.id ? t('season.you') : p.name}:</strong> {names.join(', ')}
          </p>
        );
      })}
      <SharedDays days={w.shared} />
    </>
  );

  return (
    <section className="stack track" aria-labelledby="season-title">
      {back}
      <div className="hero">
        <div>
          <p className="eyebrow">{t('season.title')}</p>
          <h2 id="season-title">{t(`track.season.${season.season}`, { years: seasonYears(season) })}</h2>
          <p className="meta">
            {t('season.songs', { count: weeks.length })} · {clock(mixSeconds(weeks))}
          </p>
        </div>
        <div className="mix-stage season-stage">
          <TrackCover notes={shown.track.notes} />
        </div>
        <div className="mix-chapter" aria-live="polite">
          <p className="eyebrow">{t('season.week', { week: shown.week, n: current + 1, of: weeks.length })}</p>
          <h3>{songName(t, shown)}</h3>
          {story(shown)}
        </div>
        <div className="actions">
          <button
            type="button"
            className="cta"
            onClick={() => (playing ? stop() : play(current === last ? 0 : current))}
          >
            {t(playing ? 'track.stop' : 'finale.play')}
          </button>
          <button type="button" className="ghost" disabled={current === 0} onClick={() => go(current - 1)}>
            {t('finale.previous')}
          </button>
          <button type="button" className="ghost" disabled={current === last} onClick={() => go(current + 1)}>
            {t('finale.next')}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>{t(partners.length > 0 ? 'season.storyShared' : 'season.story')}</h3>
        <ol className="mix-story">
          {weeks.map((w) => (
            <li key={w.track.weekStart}>
              <h4>
                {songName(t, w)} <span className="muted small">{t('track.week', { week: w.week })}</span>
              </h4>
              {story(w)}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
