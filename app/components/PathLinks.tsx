import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toIsoDate, weekOf, weekTrack, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { SONG_HASH, genreOf, useJourneySongs } from '../journeySongs.ts';
import { BLOCK_HASH, JOURNEY_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { ADVENTURE_HASH, useStory } from '../storyData.ts';
import { usePathWorld, type PracticeData } from '../practiceData.ts';
import { rhythmLine } from '../rhythmLine.ts';
import { mondayIso, TRACK_HASH, useTrackData } from '../trackData.ts';

/** The rest of the Pfad, one line each: where it stands and the way in. Details live on their own pages (#139). */
export function PathLinks({ profile, data, today }: { profile: Profile; data: PracticeData; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const weekStart = mondayIso(new Date(`${today}T12:00`));
  const world = usePathWorld(profile);
  const trackData = useTrackData(profile, weekStart);
  const exercises = useExercises(lang);
  const lastDay = weekOf(new Date(`${today}T12:00`))
    .map(toIsoDate)
    .at(-1)!;
  const snacks = useLiveQuery(
    async () =>
      (await db.plannedSnacks.where('profileId').equals(profile.id).toArray()).filter(
        (s) => s.on >= today && s.on <= lastDay,
      ).length,
    [profile.id, today, lastDay],
  );
  const songs = useJourneySongs(profile, today);
  const story = useStory(profile);
  if (!world || !trackData || !exercises || !songs || snacks === undefined || story === undefined) return null;
  const song = songs[0]?.song;

  const { notes } = weekTrack({ weekStart, profileIds: [profile.id], ...trackData, catalogue: activityCatalogue });
  const at = { world, profile, today };
  const rhythms = [data.enrollment, data.microEnrollment].flatMap((e) => rhythmLine(t, lang, at, e)?.name ?? []);
  const { active } = data;
  const links = [
    {
      href: ADVENTURE_HASH,
      title: t('story.title'),
      text: !story
        ? t('story.linkText')
        : story.finished
          ? t('story.linkEnd', { name: story.story.name[lang] })
          : `${story.story.name[lang]} · ${t('story.episode', { n: story.episode + 1, of: story.story.episodes.length })}`,
    },
    {
      href: JOURNEY_HASH,
      title: t('path.links.journey'),
      text:
        snacks > 0 ? t('snack.planned', { count: snacks }) : t('path.links.journeyText', { count: journeys.length }),
    },
    {
      href: RHYTHM_HASH,
      title: t('path.links.rhythm'),
      text: rhythms.length > 0 ? rhythms.join(' · ') : t('path.links.rhythmText'),
    },
    {
      href: BLOCK_HASH,
      title: t('practice.title'),
      text: active
        ? t('path.links.blockRunning', {
            name: exercises.find((e) => e.id === active.exerciseId)?.name[lang] ?? t('practice.unknownExercise'),
          })
        : t('path.links.blockText'),
    },
    {
      href: SONG_HASH,
      title: t('song.title'),
      text:
        song && song.bars.length > 0
          ? [t(`song.genres.${genreOf(profile)}.name`), t('song.instruments', { count: song.unlocked })].join(' · ')
          : t(songs.length > 0 ? 'song.cardEmpty' : 'song.none'),
    },
    {
      href: TRACK_HASH,
      title: t('track.title'),
      text:
        notes.length === 0
          ? t('track.cardEmpty')
          : t('track.played', { done: notes.filter((n) => n.done).length, count: notes.length }),
    },
  ];

  return (
    <nav className="card" aria-label={t('path.links.label')}>
      <ul className="link-list path-links">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href}>
              <span>
                {l.title}
                <span className="muted small">{l.text}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
