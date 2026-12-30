import {
  weekChallenges,
  type ChallengeWeek,
  type LoggedActivity,
  type PlannedSession,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { restingCheck } from './resting.ts';

export interface ChallengeData {
  logs: readonly LoggedActivity[];
  planned: readonly PlannedSession[];
  sets: readonly PracticeSet[];
}

export const challengeWeeks = (profile: Profile, today: string, { logs, planned, sets }: ChallengeData) =>
  weekChallenges({
    profile,
    today,
    logs,
    planned,
    sets,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    exercises: exerciseLibrary,
  });

/** Challenges of this week that what is planned brings by itself, as if every planned session took place. */
export function comingByPlan(profile: Profile, today: string, data: ChallengeData, week: ChallengeWeek): Set<string> {
  const rests = restingCheck(profile, today);
  const end = new Date(`${week.weekStart}T12:00`);
  end.setDate(end.getDate() + 7);
  const until = end.toISOString().slice(0, 10);
  const logs = data.planned
    .filter(
      (s) => s.profileId === profile.id && s.status === 'accepted' && s.start >= today && s.start < until && !rests(s),
    )
    .map((s): LoggedActivity => ({
      id: `plan:${s.id}`,
      profileId: s.profileId,
      activityTypeId: s.activityTypeId,
      start: s.start,
      durationMin: s.durationMin,
      source: 'manual',
      plannedSessionId: s.id,
    }));
  const then = challengeWeeks(profile, today, { ...data, logs: [...data.logs, ...logs] }).at(-1);
  return new Set(then?.weekStart === week.weekStart ? then.challenges.filter((c) => c.on).map((c) => c.key) : []);
}
