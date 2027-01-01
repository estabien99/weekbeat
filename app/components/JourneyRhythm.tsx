import { useTranslation } from 'react-i18next';
import {
  activeEnrollment,
  isPaused,
  pathById,
  rhythmPathOf,
  type Journey,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { RHYTHM_HASH } from '../pathPages.ts';
import { usePathWorld } from '../practiceData.ts';
import { rhythmLine } from '../rhythmLine.ts';
import { TakeRhythm } from './TakeRhythm.tsx';

/** The weekly rhythm as part of the journey (#177): where this week stands, or the matching one to take along. */
export function JourneyRhythm({ profile, today, journey }: { profile: Profile; today: string; journey?: Journey }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const world = usePathWorld(profile);
  if (!world) return null;
  const enrollment = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind);
  const line = rhythmLine(t, lang, { world, profile, today }, enrollment);
  const fits = journey && rhythmPathOf(journey, profile.hobbies);
  if (!line && (!fits || isPaused(profile, today))) return null;
  return (
    <div className="journey-rhythm">
      <p>
        <strong>{t('path.rhythm.title')}</strong>
        {line ? (
          <>
            <span>{line.name}</span>
            <span className="meta">{line.text}</span>
          </>
        ) : (
          <span className="meta">{t('path.rhythm.none')}</span>
        )}
      </p>
      {line ? (
        <a className="btn" href={RHYTHM_HASH}>
          {t('path.rhythm.open')}
        </a>
      ) : (
        <TakeRhythm profile={profile} today={today} pathId={fits!} switches={false} />
      )}
    </div>
  );
}
