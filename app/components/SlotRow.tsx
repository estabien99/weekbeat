import { useTranslation } from 'react-i18next';
import type { Weekday } from '../../core/index.ts';
import { PART_IDS, slotOf, type Slot } from '../setupPlan.ts';
import { Check } from './ui/Check.tsx';

/** One day of the grid of mornings, middays and evenings: in the setup, and for a week that is different. */
export function SlotRow({
  day,
  short,
  long,
  slots,
  onToggle,
}: {
  day: Weekday;
  short: string;
  long: string;
  slots: readonly Slot[];
  onToggle: (s: Slot) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <span className="slot-day" aria-hidden="true">
        {short}
      </span>
      {PART_IDS.map((p) => {
        const s = slotOf(day, p);
        const on = slots.includes(s);
        return (
          <button
            key={s}
            type="button"
            className="slot"
            aria-pressed={on}
            aria-label={t('setup.times.slot', { day: long, part: t(`setup.times.parts.${p}`) })}
            onClick={() => onToggle(s)}
          >
            {on && <Check />}
          </button>
        );
      })}
    </>
  );
}
