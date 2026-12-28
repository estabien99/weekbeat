import { useTranslation } from 'react-i18next';
import { weekTrack, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { BIG_GOAL_HASH, goalName } from '../bigGoal.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { SONG_HASH, genreOf, useJourneySongs } from '../journeySongs.ts';
import { BLOCK_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { ADVENTURE_HASH, useStory } from '../storyData.ts';
import { isPlain } from '../plain.ts';
import { usePathWorld, type PracticeData } from '../practiceData.ts';
import { rhythmLine } from '../rhythmLine.ts';
import { mondayIso, TRACK_HASH, useTrackData } from '../trackData.ts';

/**
 * The ways in under "Entdecken" (#220), below the exercise to learn: a story and the week as music. A running routine or
 * Übungsblock stands with them; everything else waits behind "Mehr". Details live on their own pages (#139).
 */
export function PathLinks({ profile, data, today }: { profile: Profile; data: PracticeData; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const weekStart = mondayIso(new Date(`${today}T12:00`));
  const world = usePathWorld(profile);
  const trackData = useTrackData(profile, weekStart);
  const exercises = useExercises(lang);
  const songs = useJourneySongs(profile, today);
  const story = useStory(profile);
  if (!world || !trackData || !exercises || !songs || story === undefined) return null;
  const song = songs[0]?.song;
  const plain = isPlain(profile);

  const { notes } = weekTrack({ weekStart, profileIds: [profile.id], ...trackData, catalogue: activityCatalogue });
  const at = { world, profile, today };
  const rhythms = [data.enrollment, data.microEnrollment].flatMap((e) => rhythmLine(t, lang, at, e)?.name ?? []);
  const { active } = data;
  const storyLink = {
    href: ADVENTURE_HASH,
    title: t('story.title'),
    text: !story
      ? t('story.linkText')
      : story.finished
        ? t('story.linkEnd', { name: story.story.name[lang] })
        : `${story.story.name[lang]} · ${t('story.episode', { n: story.episode + 1, of: story.story.episodes.length })}`,
  };
  const trackLink = {
    href: TRACK_HASH,
    title: t('track.title'),
    text:
      notes.length === 0
        ? t('path.links.trackText')
        : t('track.played', { done: notes.filter((n) => n.done).length, count: notes.length }),
  };
  const block = {
    href: BLOCK_HASH,
    title: t('practice.title'),
    text: active
      ? t('path.links.blockRunning', {
          name: exercises.find((e) => e.id === active.exerciseId)?.name[lang] ?? t('practice.unknownExercise'),
        })
      : t('path.links.blockText'),
  };
  const routines = {
    href: RHYTHM_HASH,
    title: t('path.links.rhythm'),
    text: rhythms.length > 0 ? rhythms.join(' · ') : t('path.links.rhythmText'),
  };
  const songLink = {
    href: SONG_HASH,
    title: t('song.title'),
    text:
      song && song.bars.length > 0
        ? [t(`song.genres.${genreOf(profile)}.name`), t('song.instruments', { count: song.unlocked })].join(' · ')
        : t(songs.length > 0 ? 'song.cardEmpty' : 'song.none'),
  };
  const goal = profile.bigGoal;
  const goalLink = {
    href: BIG_GOAL_HASH,
    title: t('bigGoal.title'),
    text: goal ? goalName(goal, lang) : t('bigGoal.linkText'),
  };
  const first = [
    goalLink,
    ...(plain ? [] : [storyLink, trackLink]),
    ...(active ? [block] : []),
    ...(rhythms.length > 0 ? [routines] : []),
  ];
  const more = [...(active ? [] : [block]), ...(rhythms.length > 0 ? [] : [routines]), ...(plain ? [] : [songLink])];
  const list = (links: (typeof trackLink)[]) => (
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
  );

  return (
    <nav className="card" aria-label={t('path.links.label')}>
      {list(first)}
      {more.length > 0 && (
        <details className="journey-choose">
          <summary>{t('path.links.more')}</summary>
          {list(more)}
        </details>
      )}
    </nav>
  );
}
