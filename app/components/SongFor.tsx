import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toIsoDate, type Lang, type PlannedSession, type Profile } from '../../core/index.ts';
import { leadingAim } from '../aim.ts';
import { db } from '../db.ts';
import { loadJourneyData } from '../journeyData.ts';
import { countsFor, onStageNow, songInput, songName, songSoFar } from '../setList.ts';
import { mondayIso } from '../trackData.ts';

/** On a session: the small goal it counts for, and once it is done how far that is (#347). */
export function SongFor({ profile, session }: { profile: Profile; session: PlannedSession }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const aim = leadingAim(profile);
  const facts = useLiveQuery(
    async () => ({
      logs: await db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      ...(await loadJourneyData(profile.id)),
    }),
    [profile.id],
  );
  if (!facts || !aim?.songs) return null;
  const today = toIsoDate(new Date());
  const { now, fresh } = onStageNow(aim, profile, today, mondayIso(new Date()), facts);
  const done = session.status === 'done';
  const song = (done && fresh.findLast((s) => countsFor(s, session))) || now;
  if (!song || !countsFor(song, session)) return null;
  const name = songName(song.song, aim, t, lang);
  return (
    <p className="song-for">
      {done
        ? t('setList.forDone', { name, progress: songSoFar(song, songInput(aim, profile, today, facts), t, lang) })
        : t('setList.for', { name })}
    </p>
  );
}
