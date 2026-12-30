import type { IsoDate, IsoDateTime } from '../core/index.ts';

/** How many times a friend can choose from: enough to find one, few enough to answer in a chat. */
export const TIMES_MAX = 3;

const dayOf = (t: IsoDateTime) => t.slice(0, 10);

/**
 * Another time to suggest to a friend (#230): the planner's next free slot on a day that is not suggested yet, else
 * the same time on such a day. Only a start for the form, the person changes it as they like.
 */
export function nextTime(
  used: readonly IsoDateTime[],
  free: readonly IsoDateTime[],
  days: readonly IsoDate[],
  now: IsoDateTime,
): IsoDateTime {
  const taken = new Set(used.map(dayOf));
  const fits = (t: IsoDateTime) => t > now && !taken.has(dayOf(t));
  const same = (used[0] ?? now).slice(11, 16);
  return (
    free.find((t) => fits(t) && days.includes(dayOf(t))) ??
    days.map((d) => `${d}T${same}`).find(fits) ??
    free.find((t) => t > now && !used.includes(t)) ??
    `${days.at(-1) ?? dayOf(now)}T${same}`
  );
}
