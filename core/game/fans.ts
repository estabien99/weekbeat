import { mergedSessions } from '../model/merge.ts';
import type { ActivityType, IsoDate, LoggedActivity, PlannedSession, PracticeSet, Profile } from '../model/types.ts';
import { toIsoDate, weekOf } from '../week.ts';
import { pausePeriods } from './state.ts';
import { FAN_TUNING } from './tuning.ts';

/** One of these comes with every active week, always in this order, so a late entry only ever adds somebody. */
export const WEEKLY_FANS = ['kalle', 'toni', 'heidi', 'uschi', 'horst', 'rolf'] as const;
/** These come for an occasion: a day of rest, water, something new, together, back after a break. */
export const OCCASION_FANS = ['knut', 'erna', 'olga', 'pingu', 'bruno'] as const;
/** The houseplant has been there from the start. */
export const FANS = ['gerda', ...WEEKLY_FANS, ...OCCASION_FANS] as const;
export type FanId = (typeof FANS)[number];

export interface Fan {
  id: FanId;
  /** The day they came; none for the one who was always there. */
  on?: IsoDate;
}

export interface FanInput {
  profile: Profile;
  /** All logs and sets (any person, any week). */
  logs: readonly LoggedActivity[];
  planned: readonly PlannedSession[];
  sets: readonly PracticeSet[];
  catalogue: readonly ActivityType[];
  today: IsoDate;
}

const DAY = 86_400_000;
const dayOf = (iso: string): IsoDate => iso.slice(0, 10);
const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);
const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const next = (d: IsoDate): IsoDate => new Date(Date.parse(d) + DAY).toISOString().slice(0, 10);

/**
 * The audience (#395), oldest first: derived from sessions and short exercises, never stored. It asks for no weekly goal
 * and no amount, so somebody with one short exercise a week gets the same fans. Nobody leaves: a quiet week, a pause or
 * another goal changes nothing. Only what was entered decides, so taking an entry out, or filling a long break with a late
 * one, can still change who is there.
 */
export function fansOf({ profile, logs, planned, sets, catalogue, today }: FanInput): Fan[] {
  const pauses = pausePeriods(profile, today);
  const counts = (d: IsoDate) => d <= today && !pauses.some((p) => p.from <= d && d <= p.to);
  const activities = new Map(catalogue.map((a) => [a.id, a]));
  const plannedById = new Map(planned.map((s) => [s.id, s]));
  const sessions = mergedSessions(
    logs.filter((l) => l.profileId === profile.id),
    planned,
  ).flatMap((s) => {
    const on = dayOf(s.primary.start);
    return counts(on) ? [{ on, logs: s.logs, category: activities.get(s.primary.activityTypeId)?.category }] : [];
  });
  const short = [
    ...sets.filter((s) => s.profileId === profile.id).map((s) => dayOf(s.at)),
    ...logs.filter((l) => l.profileId === profile.id && l.micro && !l.mergedIntoId).map((l) => dayOf(l.start)),
  ].filter(counts);
  const active = [...new Set([...sessions.map((s) => s.on), ...short])].sort();
  const trained = new Set(sessions.map((s) => s.on));

  const weeks = [...new Map([...active].reverse().map((d) => [mondayOf(d), d])).values()].sort();
  const fans: Fan[] = WEEKLY_FANS.flatMap((id, i) => (weeks[i] ? [{ id, on: weeks[i] }] : []));

  const came = (id: FanId, days: readonly IsoDate[]) => {
    const on = [...days].sort()[0];
    if (on) fans.push({ id, on });
  };
  // A day without a session is only known once it is over.
  const first = sessions.map((s) => s.on).sort()[0];
  let free = first && next(first);
  while (free && free < today && (trained.has(free) || !counts(free))) free = next(free);
  came('knut', free && free < today ? [free] : []);
  came(
    'erna',
    sessions.filter((s) => s.category === 'swimming' || s.category === 'water').map((s) => s.on),
  );
  const began = first && mondayOf(first);
  const known = new Set(sessions.filter((s) => mondayOf(s.on) === began).map((s) => s.category));
  came(
    'olga',
    sessions.filter((s) => s.category && !known.has(s.category)).map((s) => s.on),
  );
  came(
    'pingu',
    sessions
      .filter((s) =>
        s.logs.some((l) => {
          const p = l.plannedSessionId ? plannedById.get(l.plannedSessionId) : undefined;
          return !!p?.withProfileIds?.length || (!!p?.meet && !p.meet.asked);
        }),
      )
      .map((s) => s.on),
  );
  came(
    'bruno',
    active.filter((d, i) => i > 0 && daysBetween(active[i - 1]!, d) >= FAN_TUNING.backAfterDays),
  );

  const place = (f: Fan) => FANS.indexOf(f.id);
  return [{ id: 'gerda' }, ...fans.sort((a, b) => a.on!.localeCompare(b.on!) || place(a) - place(b))];
}
