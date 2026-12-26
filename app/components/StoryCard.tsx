import { useTranslation } from 'react-i18next';
import type { Lang, Profile } from '../../core/index.ts';
import { ADVENTURE_HASH, useStory } from '../storyData.ts';

/** On "Heute" only while the story has something new: a scene to read or a decision (#218). */
export function StoryCard({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const state = useStory(profile);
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
