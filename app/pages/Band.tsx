import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isMix, setStyle, toIsoDate, type PlanStyle, type Profile } from '../../core/index.ts';
import { BandCard } from '../components/BandCard.tsx';
import { MixCard } from '../components/MixCard.tsx';
import { StyleFields } from '../components/StyleFields.tsx';
import { WeekGoalCard } from '../components/WeekGoalCard.tsx';
import { db } from '../db.ts';
import { RHYTHM_HASH } from '../pathPages.ts';
import { ADVENTURE_HASH } from '../storyData.ts';

/** "Deine Band" under Ich (#210): how much of Weekbeat it should be, the weekly goals and the mix, in one place. */
export function Band({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query.
  const [picked, setPicked] = useState<PlanStyle | null>(null);
  const style = picked ?? profile.style ?? (isMix(profile.goals) ? 'personal' : 'simple');
  const band = style === 'personal';
  // Changing the style swaps the goals: the form starts from them once that is saved.
  const settled = picked === null || profile.style === picked;
  return (
    <>
      <div className="card">
        <StyleFields
          legend={t('style.use')}
          value={style}
          onChange={(s) => {
            setPicked(s);
            void setStyle(db, profile.id, s, toIsoDate(new Date()));
          }}
        />
        <p className="muted small">{t('style.keeps')}</p>
        {style === 'adventure' && (
          <div className="actions">
            <a className="btn" href={ADVENTURE_HASH}>
              {t('style.toStory')}
            </a>
          </div>
        )}
      </div>
      {settled && (band ? <BandCard profile={profile} /> : !isMix(profile.goals) && <WeekGoalCard profile={profile} />)}
      <MixCard profiles={[profile]} />
      <nav className="card" aria-label={t('path.links.rhythm')}>
        <ul className="link-list path-links">
          <li>
            <a href={RHYTHM_HASH}>
              <span>
                {t('path.links.rhythm')} <span className="muted small">{t('path.links.rhythmText')}</span>
              </span>
            </a>
          </li>
        </ul>
      </nav>
    </>
  );
}
