import {
  isAppointment,
  gameGoals,
  goalCovers,
  isMix,
  mergedSessions,
  restartWeeks,
  type Id,
  type IsoDate,
  type LoggedActivity,
  type OtherWeek,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

const KEY = 'weekbeat.noRestart';
const keyOf = (profileId: Id, since: IsoDate) => `${profileId}|${since}`;

/** Whether the person said "as usual" for this break; on this device only, a convenience and no part of the data. */
export function restartDeclined(profileId: Id, since: IsoDate): boolean {
  try {
    return (localStorage.getItem(KEY) ?? '').split(',').includes(keyOf(profileId, since));
  } catch {
    return false;
  }
}
export function declineRestart(profileId: Id, since: IsoDate): void {
  try {
    const others = (localStorage.getItem(KEY) ?? '').split(',').filter((k) => k && !k.startsWith(`${profileId}|`));
    localStorage.setItem(KEY, [...others, keyOf(profileId, since)].join(','));
  } catch {
    // Without storage it is offered again next time.
  }
}
/** Forgets the person's answers to it, when their history is deleted. */
export function forgetRestart(profileId: Id): void {
  try {
    const others = (localStorage.getItem(KEY) ?? '').split(',').filter((k) => k && !k.startsWith(`${profileId}|`));
    if (others.length > 0) localStorage.setItem(KEY, others.join(','));
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage nothing was remembered.
  }
}

/** One line of the offer: a week and how much it holds, as sessions where the person has one goal in sessions. */
export interface RestartStep {
  week: IsoDate;
  lighter: NonNullable<OtherWeek['lighter']>;
  sessions?: number;
}

/** The week's goal, where it is one goal in sessions. */
export const single = (profile: Profile, week: IsoDate) => {
  const [goals] = gameGoals(profile, week);
  return goals && !isMix(goals) && goals[0]?.kind === 'sessions' ? goals[0] : undefined;
};

/** The profile as if the restart had been chosen. */
const restarting = (profile: Profile, today: IsoDate): Profile => ({
  ...profile,
  otherWeeks: restartWeeks(today).map((w) => ({ ...w, days: [] })),
});

/** The weeks that hold less than usual, and what a usual one holds. */
export function restartSteps(profile: Profile, today: IsoDate): { steps: RestartStep[]; usual?: number } {
  const usual = single({ ...profile, otherWeeks: undefined }, today)?.target;
  const steps = restartWeeks(today).map((w) => ({
    ...w,
    sessions: single(restarting(profile, today), w.week)?.target,
  }));
  return { steps: steps.filter((s) => s.sessions === undefined || s.sessions !== usual), usual };
}

/**
 * Planned sessions beyond the smaller week, the latest first to go. Only where the goal counts sessions; otherwise the
 * person looks for themselves.
 */
export function beyondRestart(
  profile: Profile,
  today: IsoDate,
  logs: readonly LoggedActivity[],
  coming: readonly PlannedSession[],
): Id[] {
  const goal = single(restarting(profile, today), restartWeeks(today)[0]!.week);
  if (!goal) return [];
  const covered = (id: Id) =>
    goalCovers(
      goal,
      activityCatalogue.find((a) => a.id === id),
    );
  const done = mergedSessions(logs.filter((l) => !l.micro)).filter((m) => covered(m.primary.activityTypeId)).length;
  const booked = coming.filter(isAppointment).length;
  const free = coming.filter((s) => !isAppointment(s));
  return free.slice(Math.max(0, goal.target - done - booked)).map((s) => s.id);
}
