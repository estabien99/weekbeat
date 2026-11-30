import { useTranslation } from 'react-i18next';
import {
  BODY_AREAS,
  weekCoverage,
  type IsoDate,
  type Lang,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { Chips } from './ui/Chips.tsx';

/**
 * "Diese Woche trainiert": the body areas the person's logged sessions worked this week, and the ones still open
 * (dashed). The planner prefers open muscle groups for built-in strength workouts, so the hint says so for weeks
 * that can still be planned.
 */
export function CoverageCard({
  profile,
  weekStart,
  logs,
  sessions,
  past,
}: {
  profile: Profile;
  weekStart: IsoDate;
  logs: readonly LoggedActivity[];
  sessions: readonly PlannedSession[];
  past: boolean;
}) {
  const { t, i18n } = useTranslation();
  const exercises = useExercises((i18n.resolvedLanguage ?? 'de') as Lang);
  if (!exercises) return null;
  const c = weekCoverage({ logs, sessions, catalogue: activityCatalogue, exercises }, profile.id, weekStart);
  const covered = new Set<string>(c.covered);
  const items = BODY_AREAS.map((a) => {
    const area = t(`coverage.areas.${a.id}`);
    return covered.has(a.id) ? { text: area } : { text: t('coverage.open', { area }), open: true };
  });
  const title = t(past ? 'coverage.titlePast' : 'coverage.title');
  return (
    <section className="card coverage" aria-labelledby="coverage-title">
      <h3 id="coverage-title">{title}</h3>
      <Chips items={items} label={title} />
      {!past && <p className="muted small">{t('coverage.hint')}</p>}
    </section>
  );
}
