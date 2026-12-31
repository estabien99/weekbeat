import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isMix, toIsoDate, type Profile } from '../../core/index.ts';
import { BandCard } from '../components/BandCard.tsx';
import { ModeFields } from '../components/ModeFields.tsx';
import { WeekGoalCard } from '../components/WeekGoalCard.tsx';
import { db } from '../db.ts';
import { modeOf, saveMode, styleOf, type Mode } from '../mode.ts';
import { RHYTHM_HASH } from '../pathPages.ts';
import { ADVENTURE_HASH } from '../storyData.ts';

/** "Modus und Wochenziel" under Ich (#210, #358): how much Weekbeat does and the weekly goals, in one place. */
export function Band({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query.
  const [picked, setPicked] = useState<Mode | null>(null);
  const mode = picked ?? modeOf(profile);
  // Changing the mode swaps the goals: the form starts from them once that is saved.
  const settled = picked === null || modeOf(profile) === picked;
  const band = styleOf(profile) === 'personal';
  return (
    <>
      <div className="card">
        <ModeFields
          value={mode}
          onChange={(m) => {
            setPicked(m);
            void saveMode(db, profile.id, m, toIsoDate(new Date()));
          }}
        />
        <p className="muted small">{t(mode === 'hand' && isMix(profile.goals) ? 'mode.keepsGoals' : 'mode.keeps')}</p>
        {mode === 'smart' && (
          <div className="actions">
            <a className="btn" href={ADVENTURE_HASH}>
              {t('mode.toStory')}
            </a>
          </div>
        )}
      </div>
      {settled && (band ? <BandCard profile={profile} /> : !isMix(profile.goals) && <WeekGoalCard profile={profile} />)}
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
