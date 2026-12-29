import { useTranslation } from 'react-i18next';
import { toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { BIG_GOAL_HASH, goalName, goalWhen } from '../bigGoal.ts';

/** One line on "Heute" (#230): the big goal and how long it still is; nothing without one. */
export function BigGoalLine({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const goal = profile.bigGoal;
  if (!goal) return null;
  return (
    <a className="card big-goal-line" href={BIG_GOAL_HASH}>
      <strong>{goalName(goal, lang)}</strong>
      <span className="muted">{goalWhen(t, goal, toIsoDate(new Date()))}</span>
    </a>
  );
}
