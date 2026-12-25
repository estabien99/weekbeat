import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chooseRemix, isoWeek, toIsoDate, type Lang, type Profile, type RemixDirection } from '../../core/index.ts';
import { Joke } from '../components/ui/Joke.tsx';
import { TrackCover } from '../components/ui/TrackRings.tsx';
import { db } from '../db.ts';
import { joke } from '../humour.ts';
import { useRemix, type RemixChoice } from '../remixData.ts';
import { TRACK_HASH } from '../trackData.ts';
import { playTrack, type TrackPlayer } from '../trackSound.ts';

/** Where the sound should go for the next weeks (#138): look, listen, then choose, or not now. */
export function Remix({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const now = new Date();
  const state = useRemix(profile, now);
  const [chosen, setChosen] = useState<RemixDirection | null>(null);
  const [playing, setPlaying] = useState(false);
  const player = useRef<TrackPlayer | null>(null);

  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  }, []);
  // No sound from a page nobody sees.
  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
    };
  }, [stop]);

  if (!state) return null;
  const listen = (c: RemixChoice) => {
    setChosen(c.direction);
    player.current = playTrack(() => ({ track: c.track, options: { withPlanned: true, profileId: profile.id } }));
    setPlaying(true);
  };
  const answer = async (direction: RemixDirection | 'later', activityTypeId?: string) => {
    stop();
    await chooseRemix(db, profile.id, {
      on: toIsoDate(now),
      direction,
      ...(activityTypeId ? { activityTypeId } : {}),
    });
    location.hash = TRACK_HASH;
  };
  const selected = state.choices.find((c) => c.direction === chosen);
  const textOf = (c: RemixChoice) =>
    c.direction !== 'new'
      ? t(`remix.${c.direction}.text`)
      : t(c.place ? 'remix.new.textPlace' : 'remix.new.text', {
          activity: c.activity?.name[lang],
          place: c.place?.name,
        });

  return (
    <section aria-labelledby="remix-title" className="stack">
      <p>
        <a href={TRACK_HASH}>‹ {t('patterns.back')}</a>
      </p>
      <div className="page-head">
        <h2 id="remix-title">{t('remix.title')}</h2>
        <p className="muted">{t(state.due ? 'remix.intro' : 'remix.notNow')}</p>
      </div>
      {state.due && (
        <>
          <div role="group" aria-label={t('remix.title')} className="forks">
            {state.choices.map((c) => (
              <button
                key={c.direction}
                type="button"
                className="fork-choice"
                aria-pressed={chosen === c.direction}
                onClick={() => listen(c)}
              >
                <TrackCover notes={c.track.notes} />
                <span>
                  <strong>{t(`remix.${c.direction}.name`)}</strong>
                  <span>{textOf(c)}</span>
                </span>
              </button>
            ))}
          </div>
          {chosen && <Joke text={joke(t, profile, chosen, isoWeek(now).week)} />}
          <div className="actions">
            {selected && (
              <button type="button" onClick={() => void answer(selected.direction, selected.activity?.id)}>
                {t('remix.take')}
              </button>
            )}
            {playing && (
              <button type="button" className="ghost" onClick={stop}>
                {t('track.stop')}
              </button>
            )}
            <button type="button" className="ghost" onClick={() => void answer('later')}>
              {t('remix.later')}
            </button>
          </div>
          <p className="muted small">{t('remix.hint')}</p>
        </>
      )}
    </section>
  );
}
