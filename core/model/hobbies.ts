import { toIsoDate, weekOf } from '../week.ts';
import type { HobbyChange, Id, IsoDate, Profile } from './types.ts';

/**
 * Hobby history (#373): what the game says about a past week goes by the hobbies of that week, as with the weekly goal
 * (`goals.ts`), so a new hobby never changes it.
 */

/** The history after the hobbies change to `next` on `today`; those a week started with are kept once. */
export function hobbiesChanged(
  profile: Pick<Profile, 'hobbies' | 'hobbyHistory'>,
  next: readonly Id[],
  today: IsoDate,
): HobbyChange[] | undefined {
  const history = profile.hobbyHistory;
  const week = toIsoDate(weekOf(new Date(`${today}T12:00`))[0]!);
  const same = next.length === profile.hobbies.length && next.every((h) => profile.hobbies.includes(h));
  if (same || history?.some((h) => h.week === week)) return history;
  return [...(history ?? []), { week, before: profile.hobbies }];
}

/** The hobbies the week that starts on `weekStart` began with, and those it ended with (or has now). */
export function hobbiesOfWeek(
  profile: Pick<Profile, 'hobbies' | 'hobbyHistory'>,
  weekStart: IsoDate,
): { began: Id[]; ended: Id[] } {
  const history = profile.hobbyHistory ?? [];
  const ended = history.find((h) => h.week > weekStart)?.before ?? profile.hobbies;
  return { began: history.find((h) => h.week === weekStart)?.before ?? ended, ended };
}
