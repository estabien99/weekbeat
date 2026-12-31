import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MODES, type Mode } from '../mode.ts';

/** How much Weekbeat does (#358): simple, smart or by hand; the same question in the setup and under "Ich". */
export function ModeFields({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="choices">
      <legend>{t('mode.title')}</legend>
      {MODES.map((m) => (
        <label key={m} className="choice">
          <input
            type="radio"
            name={id}
            checked={value === m}
            onChange={() => onChange(m)}
            aria-describedby={`${id}-${m}`}
          />
          <span>
            <strong>{t(`mode.${m}.name`)}</strong>
            <span className="style-text" id={`${id}-${m}`}>
              {t(`mode.${m}.text`)}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
