import { useTranslation } from 'react-i18next';
import type { GameWeek, Lang, WeeklyGoal } from '../../core/index.ts';
import { goalTitle } from '../band.ts';
import { kmText } from '../distance.ts';

/** This week's goals and the weeks in a row, as numbers. */
export function GoalFigures({ week, streak, lang }: { week: GameWeek; streak: number; lang: Lang }) {
  const { t } = useTranslation();
  const label = (g: WeeklyGoal) => {
    const base = t(`game.goal.${g.kind}`);
    const title = goalTitle(t, lang, g);
    return title ? `${title}: ${base}` : base;
  };
  return (
    <dl className="figures">
      {week.status !== 'paused' &&
        week.goals.map((g, i) => (
          <div key={i}>
            <dt>{label(g.goal)}</dt>
            <dd>
              {t('game.ofTarget', { done: kmText(Math.min(g.done, g.goal.target), lang), target: g.goal.target })}
            </dd>
          </div>
        ))}
      <div>
        <dt>{t('game.streak')}</dt>
        <dd>{streak}</dd>
      </div>
    </dl>
  );
}
