import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { journeyMix, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { StepPicture } from '../components/StepPicture.tsx';
import { JourneyRecord } from '../components/ui/JourneyRecord.tsx';
import { SONG_HASH, clock, genreOf, playbackOf, useJourneySongs } from '../journeySongs.ts';
import { humourOf } from '../humour.ts';
import { storyChapter } from '../journeyStory.ts';
import { JOURNEY_HASH } from '../pathPages.ts';
import { songSeconds } from '../songSound.ts';
import { useStepPictures } from '../stepPictures.ts';
import { useDateText } from '../useDateText.ts';
import { useSongPlayer } from '../useSongPlayer.ts';

/**
 * The end of a journey (#139): its final mix, played with the story of how it went and the person's own pictures.
 * The story moves on with the music, or with the buttons without any sound; below it is all there to read.
 */
export function Mix({ profile, runId }: { profile: Profile; runId?: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const songs = useJourneySongs(profile, toIsoDate(new Date()));
  const own = songs?.find((s) => s.run.id === runId && s.progress.finished);
  const mix = own && journeyMix(own.song);
  const pictures = useStepPictures(profile.id, own?.journey.id);
  const genre = genreOf(profile);
  const { bar, start, stop } = useSongPlayer(own && mix && playbackOf(own, genre, mix.bars));
  const [picked, setPicked] = useState(0);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!songs) return null;
  const back = (
    <p>
      <a href={SONG_HASH}>‹ {t('finale.back')}</a>
    </p>
  );
  if (!own || !mix) {
    return (
      <section className="stack" aria-labelledby="mix-title">
        {back}
        <div className="card">
          <h2 id="mix-title">{t('finale.title')}</h2>
          <p>{t('finale.notYet')}</p>
        </div>
      </section>
    );
  }

  const { chapters, bars } = mix;
  const playing = bar !== undefined;
  // While it plays, the music turns the pages.
  const current = playing ? bars[bar]!.part : picked;
  const story = chapters.map((c) => storyChapter(t, lang, dateText, humourOf(profile), own, c));
  const shown = story[current]!;
  const pictureOf = (i: number) => pictures?.get(chapters[i]!.part?.step.step.id ?? '');
  const picture = pictureOf(current);
  // Played to the end, the story stays on its last page.
  const play = (i: number) => start(chapters[i]!.from, () => setPicked(chapters.length - 1));
  const go = (i: number) => {
    setPicked(i);
    if (playing) play(i);
  };
  const pause = () => {
    setPicked(current);
    stop();
  };

  return (
    <section className="stack track" aria-labelledby="mix-title">
      {back}
      <div className="hero">
        <div>
          <p className="eyebrow">{t('finale.done')}</p>
          <h2 id="mix-title">{own.journey.name[lang]}</h2>
          <p className="meta">
            {t(`song.genres.${genre}.name`)} · {clock(songSeconds(genre, bars.length))}
          </p>
        </div>
        <div className="mix-stage">
          {picture ? (
            <img src={picture.image} alt={t('finale.pictureAlt', { name: shown.title })} />
          ) : (
            <JourneyRecord journey={own.journey} progress={own.progress} />
          )}
        </div>
        <div className="mix-chapter" aria-live="polite">
          <p className="eyebrow">{t('finale.chapter', { n: current + 1, of: chapters.length })}</p>
          <h3>{shown.title}</h3>
          <p>{shown.text}</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="cta"
            onClick={() => (playing ? pause() : play(current === chapters.length - 1 ? 0 : current))}
          >
            {t(playing ? 'track.stop' : 'finale.play')}
          </button>
          <button type="button" className="ghost" disabled={current === 0} onClick={() => go(current - 1)}>
            {t('finale.previous')}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={current === chapters.length - 1}
            onClick={() => go(current + 1)}
          >
            {t('finale.next')}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>{t('finale.story')}</h3>
        <p className="muted">{t('finale.pictureHint')}</p>
        <ol className="mix-story">
          {story.map((c, i) => {
            const step = chapters[i]!.part?.step.step;
            return (
              <li key={step?.id ?? chapters[i]!.kind}>
                <h4>{c.title}</h4>
                <p>{c.text}</p>
                {step && pictures && (
                  <StepPicture
                    profileId={profile.id}
                    journeyId={own.journey.id}
                    stepId={step.id}
                    name={c.title}
                    picture={pictureOf(i)}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="card">
        <h3>{t('finale.after')}</h3>
        <p>{t('finale.afterText')}</p>
        <div className="actions">
          <a className="btn" href={JOURNEY_HASH}>
            {t('journey.now.chooseNext')}
          </a>
        </div>
      </div>
    </section>
  );
}
