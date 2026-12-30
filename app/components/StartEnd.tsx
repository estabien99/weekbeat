import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { useStartEnd } from '../useStartEnd.ts';

/** The two time fields and the length they make. */
export function StartEnd({
  times,
  fixedLength = false,
  onChange,
  children,
}: {
  times: ReturnType<typeof useStartEnd>;
  /** The length can't be changed (a timed workout): the end only follows the start. */
  fixedLength?: boolean;
  onChange: () => void;
  /** More fields in the same row. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <div className="row">
        <label className="inline" htmlFor={`${id}-start`}>
          <span>{t('logEditor.start')}</span>
          <input
            id={`${id}-start`}
            type="time"
            value={times.time}
            onChange={(e) => {
              onChange();
              times.setTime(e.target.value);
            }}
          />
        </label>
        <label className="inline" htmlFor={`${id}-end`}>
          <span>{t('logEditor.end')}</span>
          <input
            id={`${id}-end`}
            type="time"
            value={times.end}
            disabled={fixedLength}
            onChange={(e) => {
              onChange();
              times.setEnd(e.target.value);
            }}
          />
        </label>
        {children}
      </div>
      <p className="muted session-length">{times.end ? t('today.minutes', { count: times.duration }) : ''}</p>
    </>
  );
}
