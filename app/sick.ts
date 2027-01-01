import {
  isAppointment,
  isHardSession,
  isMix,
  gameGoals,
  goalCovers,
  mergedSessions,
  toIsoDate,
  weekOf,
  type Id,
  type IsoDate,
  type LighterWeek,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
  type SickReturn,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { single } from './restart.ts';

/** Sick mode on "Heute" (#388): what is on hold, and what the way back looks like before the person takes it. */

/** Planned sessions and dates this many days ahead are shown while somebody is sick. */
export const SICK_AHEAD = 7;

export const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
export const mondayOf = (d: IsoDate): IsoDate => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);

/** The days "since when" can name: today, then back to `restDays` ago or the day the person got sick. */
export const wellChoices = (sickSince: IsoDate, today: IsoDate, restDays: number): IsoDate[] =>
  Array.from({ length: restDays + 1 }, (_, n) => addDays(today, -n)).filter((d) => d >= sickSince);

/** A week of the way back and what it holds, in sessions where the person has one goal in sessions. */
export interface ReturnWeek extends LighterWeek {
  sessions?: number;
  usual?: number;
}

const inWeek = (profile: Profile, w: LighterWeek): Profile => ({ ...profile, otherWeeks: [{ ...w, days: [] }] });

/** The weeks that really hold less. Of a week that is nearly over only its sessions are shown, not a number. */
export function returnWeeks(profile: Profile, back: SickReturn): ReturnWeek[] {
  return back.weeks
    .filter((w) => w.week >= back.first || back.weeks[1] === undefined || back.weeks[0] !== w)
    .map((w) => ({
      ...w,
      sessions: single(inWeek(profile, w), w.week)?.target,
      usual: single({ ...profile, otherWeeks: undefined }, w.week)?.target,
    }))
    .filter((w) => w.sessions === undefined || w.sessions !== w.usual);
}

/**
 * Planned sessions that no longer go with the way back: hard ones, and those beyond a smaller week, the latest first to
 * go. Only suggested; the person ticks them. Booked classes and dates with others stay.
 */
export function beyondReturn(
  profile: Profile,
  back: SickReturn,
  logs: readonly LoggedActivity[],
  coming: readonly PlannedSession[],
): Id[] {
  return back.weeks.flatMap((w) => {
    const end = addDays(w.week, 7);
    const sorted = coming
      .filter((s) => s.start >= back.first && s.start >= w.week && s.start < end)
      .sort((a, b) => a.start.localeCompare(b.start));
    const activity = (id: Id) => activityCatalogue.find((a) => a.id === id);
    const free = sorted.filter((s) => !isAppointment(s));
    const hard = free.filter((s) => isHardSession({ activity: activity(s.activityTypeId), effort: s.effort }));
    const easy = free.filter((s) => !hard.includes(s));
    const own = inWeek(profile, w);
    const [goals] = gameGoals(own, w.week);
    const goal = goals && !isMix(goals) ? single(own, w.week) : undefined;
    if (!goal) return hard.map((s) => s.id);
    const done = mergedSessions(logs.filter((l) => !l.micro && l.start >= w.week && l.start < end)).filter((m) =>
      goalCovers(goal, activity(m.primary.activityTypeId)),
    ).length;
    const room = Math.max(0, goal.target - done - (sorted.length - free.length));
    return [...hard, ...easy.slice(room)].map((s) => s.id);
  });
}
