import { useTranslation } from 'react-i18next';
import type { Effect } from '../../brings.ts';

/** What a record brings, the same words and colours on every page (#339); a star where the goal in front asks for it. */
export function Brings({
  effects,
  goal,
  plus = false,
  line,
}: {
  effects: readonly Effect[];
  goal: boolean;
  plus?: boolean;
  /** What it is for in one line, instead of a list (#384). */
  line?: { text: string; goal: boolean } | undefined;
}) {
  const { t } = useTranslation();
  if (line)
    return (
      <span className="brings">
        <span className={line.goal ? 'brings-goal' : undefined}>
          {line.goal && '★ '}
          {line.text}
        </span>
      </span>
    );
  if (effects.length === 0 && !goal) return null;
  return (
    <span className="brings">
      {goal && <span className="brings-goal">★ {t('week.lane.goal')}</span>}
      {effects.map((e) => (
        <span key={e} className={`brings-effect effect-${e}`}>
          {plus && '+1 '}
          {t(`aim.part.${e}`)}
        </span>
      ))}
    </span>
  );
}
