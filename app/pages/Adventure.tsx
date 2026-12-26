import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  findsOf,
  linesOf,
  nextScene,
  pickInStory,
  restAdventure,
  resumeAdventure,
  startAdventure,
  storyState,
  type Id,
  type Lang,
  type Profile,
  type StoryState,
} from '../../core/index.ts';
import { StoryArt } from '../components/StoryArt.tsx';
import { db } from '../db.ts';
import { localDateTime } from '../format.ts';
import { PATH_HASH } from '../pathPages.ts';
import { STORIES } from '../stories/index.ts';
import { useStory } from '../storyData.ts';

/** "Abenteuer" (#218): choose a story, read the scene that is open, decide, and see what came on board. */
export function Adventure({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const state = useStory(profile);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <section className="stack" aria-labelledby="adventure-title">
      <p>
        <a href={PATH_HASH}>‹ {t('nav.path')}</a>
      </p>
      <h2 id="adventure-title">{t('story.title')}</h2>
      {state === undefined ? null : state ? (
        <Reading profile={profile} state={state} />
      ) : (
        <>
          <p>{t('story.intro')}</p>
          <Choose profile={profile} />
        </>
      )}
    </section>
  );
}

/** The stories to choose from; without the one being read. One begun earlier goes on where it was. */
function Choose({ profile, without }: { profile: Profile; without?: Id }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <>
      {STORIES.filter((s) => s.id !== without).map((s) => {
        const old = storyState(
          { ...profile, adventures: profile.adventures?.filter((r) => r.storyId === s.id) },
          STORIES,
          [],
        );
        const begun = !!old && !old.finished;
        return (
          <div key={s.id} className="hero">
            <StoryArt storyId={s.id} finds={begun ? findsOf(s, old.run).map((f) => f.id) : []} />
            <h3>{s.name[lang]}</h3>
            <p>{s.teaser[lang]}</p>
            <p className="meta">{t('story.length', { count: s.episodes.length })}</p>
            <div className="actions">
              <button
                type="button"
                className="cta"
                onClick={() =>
                  void (begun
                    ? resumeAdventure(db, profile.id, s.id)
                    : startAdventure(db, profile.id, s.id, localDateTime(new Date())))
                }
              >
                {t(begun ? 'story.resume' : 'story.start', { name: s.name[lang] })}
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

function Reading({ profile, state }: { profile: Profile; state: StoryState }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const { story, run, at, scene } = state;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(`${run.storyId}|${run.startedAt}|${at}`);
  // A new scene replaces the button that was tapped: go to its heading.
  useEffect(() => {
    const now = `${run.storyId}|${run.startedAt}|${at}`;
    if (shown.current === now) return;
    shown.current = now;
    heading.current?.focus();
  }, [run.storyId, run.startedAt, at]);
  const finds = findsOf(story, run);
  const picked = scene.choices?.find((c) => run.picks.includes(c.id));
  const earlier = story.episodes.flatMap((e) => e.scenes).slice(0, at);
  return (
    <>
      <div className="hero story">
        <StoryArt storyId={story.id} finds={finds.map((f) => f.id)} />
        <p className="eyebrow">
          {t('story.episode', { n: state.episode + 1, of: story.episodes.length })}:{' '}
          {story.episodes[state.episode]!.title[lang]}
        </p>
        <h3 ref={heading} tabIndex={-1}>
          {scene.title[lang]}
        </h3>
        {linesOf(scene, run.picks).map((l) => (
          <p key={l.de}>{l[lang]}</p>
        ))}
        {state.choose && (
          <div className="story-choices" role="group" aria-label={t('story.choose')}>
            <p>
              <strong>{t('story.choose')}</strong>
            </p>
            {scene.choices!.map((c) => (
              <button
                key={c.id}
                type="button"
                className="cta"
                onClick={() => {
                  // The buttons are gone after the tap.
                  heading.current?.focus();
                  void pickInStory(
                    db,
                    profile.id,
                    at,
                    c.id,
                    scene.choices!.map((x) => x.id),
                  );
                }}
              >
                {c.label[lang]}
              </button>
            ))}
          </div>
        )}
        <div role="status">
          {picked && <p className="story-picked">{t('story.picked', { choice: picked.label[lang] })}</p>}
          {!state.choose && !state.next && !state.finished && <p>{t('story.waits')}</p>}
          {state.finished && <p>{t('story.end')}</p>}
        </div>
        {state.next && (
          <div className="actions">
            <button type="button" className="cta" onClick={() => void nextScene(db, profile.id, at)}>
              {t('story.next')}
            </button>
          </div>
        )}
        {state.finished && (
          <div className="actions">
            <button
              type="button"
              className="cta"
              onClick={() => void startAdventure(db, profile.id, story.id, localDateTime(new Date()))}
            >
              {t('story.again')}
            </button>
          </div>
        )}
      </div>

      {finds.length > 0 && (
        <div className="card">
          <h3>{story.collects[lang]}</h3>
          <ul>
            {finds.map((f) => (
              <li key={f.id}>{f.find[lang]}</li>
            ))}
          </ul>
        </div>
      )}

      {earlier.length > 0 && (
        <details className="card">
          <summary>{t('story.earlier')}</summary>
          {earlier.map((s) => (
            <div key={s.title.de} className="story-past">
              <h4>{s.title[lang]}</h4>
              {linesOf(s, run.picks).map((l) => (
                <p key={l.de}>{l[lang]}</p>
              ))}
            </div>
          ))}
        </details>
      )}

      {state.finished ? (
        <Choose profile={profile} without={story.id} />
      ) : (
        <details key={story.id} className="card">
          <summary>{t('story.other')}</summary>
          <p>{t('story.otherText')}</p>
          <Choose profile={profile} without={story.id} />
        </details>
      )}

      <div className="card">
        <p className="muted small">{t('story.how')}</p>
        {!state.finished && (
          <button
            type="button"
            className="ghost"
            aria-pressed={!!run.resting}
            onClick={() => void restAdventure(db, profile.id, !run.resting)}
          >
            {t('story.rest')}
          </button>
        )}
        {run.resting && <p className="small">{t('story.resting')}</p>}
      </div>
    </>
  );
}
