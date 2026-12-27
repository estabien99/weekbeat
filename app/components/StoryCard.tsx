import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { correctable, declineStories, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { ADVENTURE_HASH, useStory } from '../storyData.ts';

/** On "Heute" only while the story has something new (#218), and for three days as an offer after the first session (#220, #230). */
export function StoryCard({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const state = useStory(profile);
  if (state === null) return <StoryOffer profile={profile} />;
  if (!state || state.run.resting || !(state.next || state.choose)) return null;
  return (
    <section className="card" aria-labelledby="story-card">
      <h3 id="story-card">{state.story.name[lang]}</h3>
      <p>{t(state.choose ? 'story.cardChoose' : 'story.cardNext')}</p>
      <div className="actions">
        <a className="btn" href={ADVENTURE_HASH}>
          {t('story.read')}
        </a>
      </div>
    </section>
  );
}

/** Days the offer stays, the day of the first session included. */
const OFFER_DAYS = 3;

function StoryOffer({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const [declined, setDeclined] = useState(false);
  const answer = useRef<HTMLParagraphElement>(null);
  // Short breaks are not sessions: the offer waits for a real one, logged here and not brought in by a watch.
  const first = useLiveQuery(async () => {
    const own = await db.loggedActivities
      .where('profileId')
      .equals(profile.id)
      .filter((l) => !l.micro && correctable(l))
      .toArray();
    return own.map((l) => l.start.slice(0, 10)).sort()[0];
  }, [profile.id]);
  const now = new Date();
  const since = toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (OFFER_DAYS - 1)));
  // The button that was tapped is gone: go on at the answer.
  useEffect(() => {
    if (declined) answer.current?.focus();
  }, [declined]);
  if (declined)
    return (
      <p ref={answer} className="muted" tabIndex={-1}>
        {t('story.offer.declined')}
      </p>
    );
  // Left unanswered it goes away by itself; the story stays where the others are.
  if (!first || first < since || profile.adventures) return null;
  return (
    <section className="card" aria-labelledby="story-offer">
      <h3 id="story-offer">{t('story.offer.title')}</h3>
      <p>{t('story.offer.text')}</p>
      <div className="actions">
        <a className="btn" href={ADVENTURE_HASH}>
          {t('story.offer.yes')}
        </a>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setDeclined(true);
            void declineStories(db, profile.id);
          }}
        >
          {t('story.offer.no')}
        </button>
      </div>
    </section>
  );
}
