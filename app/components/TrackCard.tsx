import { useTranslation } from 'react-i18next';
import { weekTrack, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { mondayIso, TRACK_HASH, useTrackData } from '../trackData.ts';
import { TrackCover } from './ui/TrackRings.tsx';

/** The way to "Your track" (#138): this week's cover and how much of it already plays. */
export function TrackCard({ profile, now }: { profile: Profile; now: Date }) {
  const { t } = useTranslation();
  const weekStart = mondayIso(now);
  const data = useTrackData(profile, weekStart);
  if (!data) return null;
  const { notes } = weekTrack({ weekStart, profileIds: [profile.id], ...data, catalogue: activityCatalogue });
  return (
    <section className="card track-card" aria-labelledby="track-card-title">
      <TrackCover notes={notes} />
      <div>
        <h3 id="track-card-title">{t('track.title')}</h3>
        <p className="muted">
          {notes.length === 0
            ? t('track.cardEmpty')
            : t('track.played', { done: notes.filter((n) => n.done).length, count: notes.length })}
        </p>
        <a className="btn" href={TRACK_HASH}>
          {t('track.open')}
        </a>
      </div>
    </section>
  );
}
