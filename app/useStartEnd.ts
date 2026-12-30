import { useState } from 'react';
import { endTime } from './format.ts';

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const DAY = 24 * 60;
/** An end before the start means past midnight, but only for a session up to this long; else it is a typing slip. */
const LONGEST_PAST_MIDNIGHT = DAY / 2;

/** Minutes from start to end; an end before the start is on the next day. */
export const minutesBetween = (start: string, end: string) => (minutesOf(end) - minutesOf(start) + DAY) % DAY;

/** Whether the end the person set can't be meant: no length, or "past midnight" for far too long. */
export const badEnd = (start: string, min: number) =>
  min === 0 || (minutesOf(start) + min > DAY && min > LONGEST_PAST_MIDNIGHT);

/**
 * Start and length of a session, typed in as start and end (#314). A new start moves the end along, so the length
 * stays until the person sets the end. `problem` is the key of the error to show, if any.
 */
export function useStartEnd(start: string, minutes: number | undefined) {
  const [time, setTime] = useState(start);
  /** `undefined` while the end is empty. */
  const [duration, setDuration] = useState(minutes);
  const [endSet, setEndSet] = useState(false);
  const end = time && duration !== undefined ? endTime(`2026-01-01T${time}`, duration) : '';
  const problem =
    !time || duration === undefined
      ? 'errors.time'
      : endSet && badEnd(time, duration)
        ? 'errors.endBeforeStart'
        : undefined;
  return {
    time,
    setTime,
    duration,
    setDuration: (min: number) => {
      setEndSet(false);
      setDuration(min);
    },
    end,
    setEnd: (value: string) => {
      setEndSet(true);
      setDuration(value && time ? minutesBetween(time, value) : undefined);
    },
    problem,
  };
}
