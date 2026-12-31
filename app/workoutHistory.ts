import {
  hadFewRounds,
  tiredFor,
  type Exercise,
  type Id,
  type LoggedActivity,
  type MixHistory,
  type PlannedSession,
  type WorkoutTemplate,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';

export interface PastTraining {
  sessions: readonly PlannedSession[];
  logs: readonly LoggedActivity[];
  /** Exercises the person keeps swapping or leaving out (`putOffBy`). */
  putOff: ReadonlySet<Id>;
}

/** What the person did before a session, for each workout it could have (#357). */
export function historyFor(
  session: { id?: Id; profileId: Id; start: string },
  { sessions, logs, putOff }: PastTraining,
  exercises: readonly Exercise[],
): (template: WorkoutTemplate) => MixHistory {
  const tired = tiredFor(session, sessions, logs, { exercises, catalogue: activityCatalogue, rules: knowledgeRules });
  return (template) => ({ tired, putOff, small: hadFewRounds(template.id, session, sessions) });
}
