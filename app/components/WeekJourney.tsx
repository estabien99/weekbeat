import { useTranslation } from 'react-i18next';
import { inPool, journeyDays, type JourneyFocus, type Lang, type PlannedSession } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { JOURNEY_HASH } from '../pathPages.ts';

/** The week's line about the journey (#177): the open step and on how many days this week has it. */
export function WeekJourney({
  focus,
  weekStart,
  sessions,
  suggested,
  planLabel,
}: {
  focus: JourneyFocus;
  weekStart: string;
  sessions: readonly PlannedSession[];
  /** Days the shown proposal has for the step; without a proposal the line says how to get one. */
  suggested?: number;
  /** What the button for a proposal says right now. */
  planLabel: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercise = exerciseLibrary.find((e) => e.id === focus.exerciseId);
  const pool = inPool(exercise);
  const count = journeyDays(focus, weekStart, sessions).length;
  const text =
    count > 0
      ? t('week.journeyDays', { count })
      : suggested && !pool
        ? t('week.journeySuggested', { count: suggested })
        : t('week.journeyNone');
  return (
    <section className="card week-journey" aria-labelledby="week-journey">
      <p className="step">{t('week.journey', { name: focus.journeyName[lang] })}</p>
      <h3 id="week-journey">{exercise?.name[lang]}</h3>
      <p className="muted">
        {text}
        {count === 0 && pool && ` ${t('journey.pool.week')}`}
        {count === 0 && !pool && suggested === undefined && ` ${t('week.journeyHint', { button: planLabel })}`}
      </p>
      <a href={JOURNEY_HASH}>{t('journey.now.open')}</a>
    </section>
  );
}
