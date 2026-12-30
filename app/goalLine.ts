import { gameGoals, sessionsAsked, type Profile, type WeeklyGoal } from '../core/index.ts';

/**
 * Sessions the person's goals ask for, when all of them count sessions (#288). Undefined otherwise: minutes or
 * kilometres can't be compared with a number of sessions.
 */
export const sessionsGoal = (goals: readonly WeeklyGoal[]): number | undefined =>
  goals.length > 0 && goals.every((g) => g.kind === 'sessions') ? sessionsAsked(goals) : undefined;

/** The same for one week: less in a quieter one. */
export const sessionsGoalOf = (
  profile: Pick<Profile, 'goals' | 'goalHistory' | 'remixes' | 'otherWeeks'>,
  weekStart: string,
): number | undefined => sessionsGoal(gameGoals(profile, weekStart)[0] ?? []);
