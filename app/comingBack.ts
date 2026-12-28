import { breakSince, isPaused, toIsoDate, type IsoDate, type LoggedActivity, type Profile } from '../core/index.ts';

/**
 * Back after a trip or a quiet week (#230). A longer break has the gentle restart (`breakSince`); a week or so only
 * needs a first step. The days here are product tuning, not training rules.
 */

/** This many days without a session are a gap, for someone who usually trains more often than weekly. */
const GAP_DAYS = 7;
const OFTEN = { sessions: 4, days: 21 };
/** A trip that was entered counts from this many days away, and this long after it. */
const TRIP_DAYS = 3;
const AFTER_TRIP_DAYS = 5;

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};

/** What the person comes back from, as a key for "I don't need this"; undefined when there is nothing to offer. */
export function comingBack(
  profile: Profile,
  logs: readonly Pick<LoggedActivity, 'profileId' | 'start' | 'micro'>[],
  today: IsoDate,
): string | undefined {
  if (isPaused(profile, today) || breakSince(profile, logs, today)) return undefined;
  const away = (profile.otherWeeks ?? []).flatMap((w) =>
    w.days.filter((d) => d.away).map((d) => addDays(w.week, d.day - 1)),
  );
  if (away.includes(today)) return undefined;
  const days = [...new Set(logs.filter((l) => l.profileId === profile.id && !l.micro).map((l) => l.start.slice(0, 10)))]
    .filter((d) => d <= today)
    .sort();
  const last = days.at(-1);
  if (!last) return undefined;

  let home = away
    .filter((d) => d < today)
    .sort()
    .at(-1);
  if (home && home >= addDays(today, -AFTER_TRIP_DAYS) && last <= home) {
    const back = home;
    let length = 0;
    for (; away.includes(home); home = addDays(home, -1)) length++;
    if (length >= TRIP_DAYS) return `trip:${back}`;
  }
  const often = days.filter((d) => d > addDays(last, -OFTEN.days)).length >= OFTEN.sessions;
  return often && last <= addDays(today, -GAP_DAYS) ? `gap:${last}` : undefined;
}
