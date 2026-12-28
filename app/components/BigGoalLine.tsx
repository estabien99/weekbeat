import { useTranslation } from 'react-i18next';
import { toIsoDate, weeksTo, type Lang, type Profile } from '../../core/index.ts';
import { BIG_GOAL_HASH, goalName } from '../bigGoal.ts';

/** One line on "Heute" (#230): the big goal and how long it still is; nothing without one. */
export function BigGoalLine({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const goal = profile.bigGoal;
  if (!goal) return null;
  const today = toIsoDate(new Date());
  const weeks = weeksTo(goal, today);
  const when =
    goal.date < today
      ? t('bigGoal.line.over')
      : goal.date === today
        ? t('bigGoal.line.today')
        : weeks === 0
          ? t('bigGoal.line.thisWeek')
          : t('bigGoal.line.weeks', { count: weeks });
  return (
    <a className="card big-goal-line" href={BIG_GOAL_HASH}>
      <strong>{goalName(goal, lang)}</strong>
      <span className="muted">{when}</span>
    </a>
  );
}
