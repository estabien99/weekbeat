import { gameGoals } from '../model/remix.ts';
import { goalAmount, goalCovers, isMix, roundAmount } from '../model/goals.ts';
import { distanceOf, mergedSessions } from '../model/merge.ts';
import type { ActivityType, IsoDate, LoggedActivity, PlannedSession, Profile, WeeklyGoal } from '../model/types.ts';

export interface BandPart {
  goal: WeeklyGoal;
  done: number;
  /** What accepted sessions still bring. */
  planned: number;
}

/** A week's goals side by side (#210): what is done and what is planned for each. Empty with one goal for the week. */
export function bandWeek(
  profile: Pick<Profile, 'id' | 'goals' | 'goalHistory' | 'remixes' | 'otherWeeks'>,
  week: { start: IsoDate; end: IsoDate },
  logs: readonly LoggedActivity[],
  sessions: readonly PlannedSession[],
  catalogue: readonly ActivityType[],
): BandPart[] {
  const goals = gameGoals(profile, week.start)[0]!;
  if (!isMix(goals)) return [];
  const within = (iso: string) => iso.slice(0, 10) >= week.start && iso.slice(0, 10) <= week.end;
  const activity = (id: string) => catalogue.find((a) => a.id === id);
  const merged = mergedSessions(
    logs.filter((l) => l.profileId === profile.id && within(l.start)),
    sessions,
  );
  const logged = new Set(merged.flatMap((m) => m.logs.flatMap((l) => l.plannedSessionId ?? [])));
  const open = sessions.filter(
    (s) => s.profileId === profile.id && s.status === 'accepted' && within(s.start) && !logged.has(s.id),
  );
  return goals.map((goal) => ({
    goal,
    done: roundAmount(
      merged
        .filter((m) => goalCovers(goal, activity(m.primary.activityTypeId)))
        .reduce((n, m) => {
          const durationMin = Math.max(...m.logs.map((l) => l.durationMin));
          return n + goalAmount(goal, { durationMin, distanceKm: distanceOf(m.logs) });
        }, 0),
    ),
    planned: roundAmount(
      open.filter((s) => goalCovers(goal, activity(s.activityTypeId))).reduce((n, s) => n + goalAmount(goal, s), 0),
    ),
  }));
}
