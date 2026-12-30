import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setRest, type Id } from '../../core/index.ts';
import { db } from '../db.ts';
import { clock, keepScreenOn, tone } from '../intervalClock.ts';

/** Lengths to pick from, not advice: short and long rests worked equally well (`acsm-rest-between-sets-free`). */
const RESTS = [30, 60, 90, 120, 180];

/** The rest since the last set (#230): counts up, or down to a length the person picked. Nothing moves on by itself. */
export function RestClock({
  since,
  restSec,
  profileId,
}: {
  since: number;
  restSec: number | undefined;
  profileId: Id;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [now, setNow] = useState(() => Date.now());
  const elapsed = Math.max(0, Math.floor((now - since) / 1000));
  const over = restSec !== undefined && elapsed >= restSec;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    const off = keepScreenOn();
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, []);
  const before = useRef(over);
  useEffect(() => {
    if (over && !before.current) tone(true);
    before.current = over;
  }, [over]);

  const options = restSec === undefined || RESTS.includes(restSec) ? RESTS : [...RESTS, restSec].sort((a, b) => a - b);
  return (
    <div className="rest-clock">
      <div>
        <p className="muted small" id={`${id}-label`}>
          {t('workout.restClock.title')}
        </p>
        <p className="rest-time" role="timer" aria-labelledby={`${id}-label`}>
          {clock(restSec === undefined ? elapsed : Math.max(0, restSec - elapsed))}
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-length`}>{t('workout.restClock.length')}</label>
        <select
          id={`${id}-length`}
          value={restSec ?? ''}
          onChange={(e) => void setRest(db, profileId, e.target.value ? Number(e.target.value) : undefined)}
        >
          <option value="">{t('workout.restClock.free')}</option>
          {options.map((s) => (
            <option key={s} value={s}>
              {t('workout.restClock.minutes', { time: clock(s) })}
            </option>
          ))}
        </select>
      </div>
      <p role="status" className="rest-over">
        {over && t('workout.restClock.over')}
      </p>
    </div>
  );
}
