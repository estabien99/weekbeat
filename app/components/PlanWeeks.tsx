import { useTranslation } from 'react-i18next';
import type { Equipment, Lang, Path } from '../../core/index.ts';
import { workoutsOf } from '../planTurn.ts';

/** A workout plan week by week (#351): on how many days, how long and with which workouts. `now`: the week that runs. */
export function PlanWeeks({
  path,
  now,
  gear,
}: {
  path: Path;
  now?: number | undefined;
  /** What is at home: only workouts the person can do are named. */
  gear?: readonly Equipment[] | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const list = new Intl.ListFormat(lang);
  const starts = path.steps.map((_, i) =>
    path.steps.slice(0, i).reduce((n, { goal }) => n + ('weeks' in goal ? goal.weeks : 0), 1),
  );
  return (
    <ol className="plan-weeks" aria-label={t('plans.how')}>
      {path.steps.map((step, i) => {
        const { goal } = step;
        if (goal.kind !== 'days') return null;
        const from = starts[i]!;
        const to = from + goal.weeks - 1;
        const here = now !== undefined && now >= from && now <= to;
        const names = [...new Set(workoutsOf(step, gear).map((w) => w.name[lang]))];
        return (
          <li key={step.id} aria-current={here ? 'step' : undefined}>
            <strong>
              {t(to > from ? 'plans.weeks' : 'plans.one', { from, to, title: step.title[lang] })}
              {now !== undefined && now > to ? ' ✓' : ''}
            </strong>
            <span>
              {t('plans.days', { count: goal.days, minutes: step.minutes })} {list.format(names)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
