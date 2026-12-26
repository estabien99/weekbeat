import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PLAN_STYLES, type PlanStyle } from '../../core/index.ts';

/** "Wie möchtest du starten?" (#210): one thing, an adventure or a goal for each activity. */
export function StyleFields({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: PlanStyle;
  onChange: (s: PlanStyle) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {PLAN_STYLES.map((s) => (
        <label key={s} className="choice">
          <input
            type="radio"
            name={id}
            checked={value === s}
            onChange={() => onChange(s)}
            aria-describedby={`${id}-${s}`}
          />
          <span>
            <strong>{t(`style.${s}.name`)}</strong>
            <span className="style-text" id={`${id}-${s}`}>
              {t(`style.${s}.text`)}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
