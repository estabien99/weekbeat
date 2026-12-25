import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chooseRemix, isoWeek, toIsoDate, type Lang, type Profile, type RemixDirection } from '../../core/index.ts';
import { db } from '../db.ts';
import { joke } from '../humour.ts';
import type { RemixChoice } from '../remixData.ts';
import { useTrackPlayer } from '../useTrackPlayer.ts';
import { Joke } from './ui/Joke.tsx';
import { TrackCover } from './ui/TrackRings.tsx';

/** The directions to listen to and choose from (#138). Tapping one only plays it; "not now" is an answer too. */
export function RemixChoices({
  profile,
  choices,
  now,
  onDone,
}: {
  profile: Profile;
  choices: readonly RemixChoice[];
  now: Date;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [chosen, setChosen] = useState<RemixDirection | null>(null);
  const { playing, play, stop } = useTrackPlayer();

  const listen = (c: RemixChoice) => {
    setChosen(c.direction);
    play(c.track, { withPlanned: true, profileId: profile.id });
  };
  const answer = async (direction: RemixDirection | 'later', activityTypeId?: string) => {
    stop();
    await chooseRemix(db, profile.id, {
      on: toIsoDate(now),
      direction,
      ...(activityTypeId ? { activityTypeId } : {}),
    });
    onDone();
  };
  const selected = choices.find((c) => c.direction === chosen);
  const textOf = (c: RemixChoice) =>
    c.direction !== 'new'
      ? t(`remix.${c.direction}.text`)
      : t(c.place ? 'remix.new.textPlace' : 'remix.new.text', {
          activity: c.activity?.name[lang],
          place: c.place?.name,
        });

  return (
    <>
      <div role="group" aria-label={t('remix.title')} className="forks">
        {choices.map((c) => (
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
  );
}
