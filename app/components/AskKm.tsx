import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, correctLog, type Lang, type LoggedActivity } from '../../core/index.ts';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { optionalNumber } from '../memberships.ts';

/** Right after a ride or run is ticked off (#230): how far? It is saved already, so passing over it costs nothing. */
export function AskKm({ log, onDone }: { log: LoggedActivity; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [text, setText] = useState(log.distanceKm === undefined ? '' : kmText(log.distanceKm, lang));
  const [error, setError] = useState(false);
  const label = useRef<HTMLLabelElement>(null);
  // The button that was tapped is gone. The question takes the focus, not the field: that would open the keyboard.
  useEffect(() => label.current?.focus(), []);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await correctLog(db, log.id, {
        activityTypeId: log.activityTypeId,
        start: log.start.slice(0, 16),
        durationMin: log.durationMin,
        distanceKm: optionalNumber(text),
      });
      onDone();
    } catch (x) {
      if (!(x instanceof ValidationError)) throw x;
      setError(true);
    }
  };
  return (
    <form className="ask-km" onSubmit={(e) => void save(e)}>
      <label htmlFor={id} ref={label} tabIndex={-1}>
        {t('today.km')}
      </label>
      <div className="ask-km-row">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={error || undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="cta">
          {t('common.save')}
        </button>
      </div>
      {error && (
        <p id={`${id}-e`} role="alert">
          {t('errors.distanceKm')}
        </p>
      )}
    </form>
  );
}
