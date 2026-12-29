import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  completeSession,
  INSTRUMENTS,
  isoWeek,
  isoWeekday,
  pairHas,
  sharedDays,
  toIsoDate,
  weekTrack,
  type Lang,
  type Profile,
  type Song,
  type TrackNote,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { RemixCard } from '../components/RemixCard.tsx';
import { usePairs } from '../pairs.ts';
import { Joke } from '../components/ui/Joke.tsx';
import { TrackAlbums } from '../components/TrackAlbums.tsx';
import { TrackRings } from '../components/ui/TrackRings.tsx';
import { db } from '../db.ts';
import { weekdayNames } from '../format.ts';
import { joke } from '../humour.ts';
import { PATTERNS_HASH } from '../patternText.ts';
import { sessionName } from '../sessionName.ts';
import { songName } from '../songName.ts';
import { mondayIso, useChallengeDays, useTrackData } from '../trackData.ts';
import { dayAngle, onRing, slicePath } from '../trackGeometry.ts';
import { playTrack, STEPS, type TrackPlayer } from '../trackSound.ts';

const CENTER = 185;
const DAYS = [0, 1, 2, 3, 4, 5, 6];

/**
 * "Your track" (#138): the week as a round loop to look at and to hear. Sound only after a tap; everything the ring
 * shows is also in the day's list, and with reduced motion the playhead stays away.
 */
export function Track({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const now = new Date();
  const thisWeek = mondayIso(now);
  // A past week from the album, or nothing for the running one.
  const [song, setSong] = useState<Song | null>(null);
  const weekStart = song?.track.weekStart ?? thisWeek;
  const todayIndex = isoWeekday(now) - 1;
  const data = useTrackData(profile, weekStart);
  const [day, setDay] = useState(todayIndex);
  const [duet, setDuet] = useState(false);
  const [withPlanned, setWithPlanned] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState('');
  const player = useRef<TrackPlayer | null>(null);
  const head = useRef<SVGPathElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const fanfare = useChallengeDays(profile, toIsoDate(now)).length;
  const opened = (usePairs(profile, toIsoDate(now)) ?? []).filter((s) => s.openedOn);
  const bell = (n: TrackNote) => {
    const activity = activityCatalogue.find((a) => a.id === n.activityTypeId);
    return !!activity && opened.some((s) => pairHas(s.pair, activity));
  };
  const partners = data?.partners ?? [];
  const whole = weekTrack({
    weekStart,
    profileIds: [profile.id, ...(duet ? partners.map((p) => p.id) : [])],
    logs: data?.logs ?? [],
    planned: data?.planned ?? [],
    sets: data?.sets ?? [],
    snacks: data?.snacks ?? [],
    catalogue: activityCatalogue,
  });
  // A song is what was played; plans left open in a past week are not part of it.
  const track = song ? { ...whole, notes: whole.notes.filter((n) => n.done) } : whole;
  // The player asks for the newest state at every step, so changes are heard while it runs.
  const options = { withPlanned, profileId: profile.id, fanfare, bell };
  const latest = useRef({ track, options });
  useEffect(() => {
    latest.current = { track, options };
  });

  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    head.current?.setAttribute('opacity', '0');
    setPlaying(false);
  }, []);
  const start = () => {
    player.current = playTrack(
      () => latest.current,
      (step) => {
        head.current?.setAttribute('opacity', '1');
        head.current?.setAttribute('transform', `rotate(${(step / STEPS) * 360} ${CENTER} ${CENTER})`);
      },
    );
    setPlaying(true);
  };
  // No sound from a page nobody sees: leaving it or putting the app away stops the loop.
  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
      player.current = null;
    };
  }, [stop]);

  const openSong = (s: Song) => {
    stop();
    setMessage('');
    setSong(s);
    setDay(s.track.notes[0]!.day);
    // The player starts now, before the page has drawn the song.
    latest.current = { track: s.track, options };
    start();
    heading.current?.focus();
  };
  const backToNow = () => {
    stop();
    setSong(null);
    setDay(todayIndex);
    heading.current?.focus();
  };

  if (!data) return null;
  const longDays = weekdayNames(lang);
  const shortDays = weekdayNames(lang, 'short');
  const own = track.notes.filter((n) => n.profileId === profile.id);
  const ofDay = track.notes.filter((n) => n.day === day);
  const today = toIsoDate(now);

  const nameOf = (n: TrackNote) =>
    n.kind === 'sets'
      ? t('track.sets', { count: n.sets })
      : sessionName({ ...n.planned, activityTypeId: n.activityTypeId! }, lang);
  const metaOf = (n: TrackNote) =>
    [
      n.profileId === profile.id ? undefined : partners.find((p) => p.id === n.profileId)?.name,
      n.time,
      n.durationMin === undefined ? undefined : t('today.minutes', { count: n.durationMin }),
      t(`track.instruments.${n.instrument}.name`),
    ]
      .filter(Boolean)
      .join(' · ');
  const onKey = (e: KeyboardEvent, d: number) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    setDay(d);
  };
  const done = async (n: TrackNote) => {
    await completeSession(db, n.planned!.id);
    setMessage(t('track.saved', { instrument: t(`track.instruments.${n.instrument}.name`) }));
  };

  return (
    <section aria-labelledby="track-title" className="stack track">
      <p>
        <a href="#/pfad">‹ {t('track.back')}</a>
      </p>
      <div className="hero">
        <div>
          <h2 id="track-title" ref={heading} tabIndex={-1}>
            {song ? songName(t, song) : t('track.title')}
          </h2>
          <p className="meta">
            {t('track.week', { week: song?.week ?? isoWeek(now).week })} ·{' '}
            {own.length === 0
              ? t('track.empty')
              : song
                ? t('track.notes', { count: own.length })
                : t('track.played', { done: own.filter((n) => n.done).length, count: own.length })}{' '}
            · {t('track.bpm', { bpm: track.bpm })}
          </p>
        </div>
        <div className="disc">
          <svg viewBox="0 0 370 370" role="group" aria-label={t('track.discLabel')}>
            {DAYS.map((d) => {
              const notes = track.notes.filter((n) => n.day === d);
              const label = onRing(CENTER, 172, dayAngle(d));
              return (
                <g
                  key={d}
                  className="disc-day"
                  role="button"
                  tabIndex={0}
                  aria-pressed={d === day}
                  aria-label={`${shortDays[d]}, ${longDays[d]}: ${notes.map(nameOf).join(', ') || t('track.pause')}`}
                  onClick={() => setDay(d)}
                  onKeyDown={(e) => onKey(e, d)}
                >
                  <path d={slicePath(CENTER, d, 52, 157)} />
                  <text x={label.x} y={label.y + 6} textAnchor="middle">
                    {shortDays[d]}
                  </text>
                </g>
              );
            })}
            <g pointerEvents="none" aria-hidden="true">
              {DAYS.filter((d) => track.notes.every((n) => n.day !== d)).map((d) => {
                const { x, y } = onRing(CENTER, 105, dayAngle(d));
                return (
                  <text key={d} className="pause" x={x} y={y + 6} textAnchor="middle">
                    {t('track.pause')}
                  </text>
                );
              })}
              <TrackRings notes={track.notes} center={CENTER} inner={68} gap={19} width={14} />
              <path ref={head} className="playhead" d="M185 133V28" opacity="0" />
            </g>
          </svg>
          <button
            type="button"
            className="cta disc-play"
            aria-label={playing ? t('track.stop') : t('track.play')}
            onClick={playing ? stop : start}
          >
            <svg width="30" height="30" aria-hidden="true">
              <path d={playing ? 'M7 4h6v22H7zM17 4h6v22h-6z' : 'M8 3l18 12L8 27z'} fill="currentColor" />
            </svg>
          </button>
        </div>
        {(song || partners.length > 0 || own.some((n) => !n.done)) && (
          <div className="actions">
            {song && (
              <button type="button" className="ghost" onClick={backToNow}>
                {t('track.current')}
              </button>
            )}
            {partners.length > 0 && (
              <button type="button" className="ghost" aria-pressed={duet} onClick={() => setDuet(!duet)}>
                {t('track.duet', { names: partners.map((p) => p.name).join(', ') })}
              </button>
            )}
            {own.some((n) => !n.done) && (
              <button
                type="button"
                className="ghost"
                aria-pressed={withPlanned}
                onClick={() => setWithPlanned(!withPlanned)}
              >
                {t('track.withPlanned')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="card" aria-live="polite">
        <h3>{longDays[day]}</h3>
        {ofDay.length === 0 ? (
          <>
            <p>{t('track.pauseText')}</p>
            <Joke text={joke(t, profile, 'pause', day)} />
          </>
        ) : (
          <ul className="track-notes">
            {ofDay.map((n) => (
              <li key={n.id}>
                <span className={`track-dot ${n.instrument}`} aria-hidden="true" />
                <span className="track-note">
                  <strong>{nameOf(n)}</strong>
                  <span className="muted">{metaOf(n)}</span>
                </span>
                {n.done ? (
                  <span className="ok">{t('track.done')}</span>
                ) : n.profileId === profile.id && n.planned && n.planned.start.slice(0, 10) <= today ? (
                  <button
                    type="button"
                    aria-label={t('today.doneLabel', { activity: nameOf(n) })}
                    onClick={() => void done(n)}
                  >
                    {t('plan.done')}
                  </button>
                ) : (
                  <span className="muted">{t('track.planned')}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {ofDay.some((n) => n.done && n.profileId === profile.id && bell(n)) && (
          <p className="muted">{t('track.bell')}</p>
        )}
        {sharedDays(track.notes).includes(day) && (
          <>
            <p className="shared-days">{t('track.secondVoice')}</p>
            <Joke text={joke(t, profile, 'together', day)} />
          </>
        )}
      </div>
      <p role="status" className="ok">
        {message}
      </p>

      {!song && <RemixCard profile={profile} now={now} />}
      {!song && (
        <section className="card" aria-labelledby="track-patterns">
          <h3 id="track-patterns">{t('patterns.title')}</h3>
          <p className="muted">{t('patterns.cardText')}</p>
          <div className="actions">
            <a className="btn" href={PATTERNS_HASH}>
              {t('patterns.open')}
            </a>
          </div>
        </section>
      )}

      <TrackAlbums profile={profile} weekStart={thisWeek} selected={song?.track.weekStart} onPlay={openSong} />

      <section className="card" aria-labelledby="track-instruments">
        <h3 id="track-instruments">{t('track.instrumentsTitle')}</h3>
        <ul className="track-keys">
          {INSTRUMENTS.map((i) => (
            <li key={i}>
              <span className={`track-dot ${i}`} aria-hidden="true" />
              <span>
                <strong>{t(`track.instruments.${i}.name`)}</strong> {t(`track.instruments.${i}.what`)}
              </span>
            </li>
          ))}
        </ul>
        <p className="muted">{t('track.legend')}</p>
      </section>
    </section>
  );
}
