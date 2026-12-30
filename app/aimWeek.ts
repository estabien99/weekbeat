import {
  aimParts,
  collectProgress,
  mergedSessions,
  partStates,
  remixed,
  servesPart,
  sessionOfPlanned,
  type AimPartState,
  type Id,
  type IsoDate,
  type LoggedActivity,
  type PlannedSession,
  type PlannedSnack,
  type Profile,
} from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import type { AimFacts } from './aim.ts';
import { collectInput } from './collect.ts';
import { restingCheck } from './resting.ts';
import { stripDays } from './weekSum.ts';

/** A part of the goal in front with the sessions that bring it, in the order of the week. */
export interface AimPartWeek extends AimPartState {
  by: { on: IsoDate; activityTypeId: Id; done: boolean; session?: PlannedSession }[];
}

const activityOf = (id: string) => activityCatalogue.find((a) => a.id === id);

/** What the goal in front asks of the week and how it stands (#320), counted the way the planner counts. */
export function aimWeek(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  logs: readonly LoggedActivity[],
  planned: readonly PlannedSession[],
): AimPartWeek[] {
  const week = new Set(stripDays(weekStart));
  const parts = aimParts(remixed(profile, weekStart), activityCatalogue, knowledgeRules);
  if (parts.length === 0) return [];
  const own = planned.filter((s) => s.profileId === profile.id);
  const merged = mergedSessions(
    logs.filter((l) => l.profileId === profile.id && !l.micro),
    own,
  );
  const rests = restingCheck(profile, today);
  const ahead = own
    .filter((s) => {
      const on = s.start.slice(0, 10);
      return s.status === 'accepted' && week.has(on) && on >= today && !rests(s) && !sessionOfPlanned(merged, s.id);
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  const sessions = [
    ...merged
      .filter((m) => week.has(m.primary.start.slice(0, 10)))
      .map((m) => ({
        on: m.primary.start.slice(0, 10),
        activityTypeId: m.primary.activityTypeId,
        activity: activityOf(m.primary.activityTypeId),
        done: true,
        session: undefined,
      })),
    ...ahead.map((s) => ({
      on: s.start.slice(0, 10),
      activityTypeId: s.activityTypeId,
      activity: activityOf(s.activityTypeId),
      done: false,
      session: s,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  return partStates(parts, sessions, knowledgeRules).map((p) => ({
    ...p,
    by: sessions
      .filter((s) => s.activity && servesPart(p, s.activity, knowledgeRules))
      .map(({ on, activityTypeId, done, session }) => ({
        on,
        activityTypeId,
        done,
        ...(session ? { session } : {}),
      })),
  }));
}

/** What counts for a goal without parts: this week's practice days of a skill, or how far a number is. */
export type AimNow = { kind: 'skill'; done: number; ahead: number } | { kind: 'number'; done: number; target: number };

export function aimNow(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  { sets, sessions, snacks, logs }: Omit<AimFacts, 'runs'> & { snacks: readonly PlannedSnack[] },
): AimNow | undefined {
  const { aim } = profile;
  if (aim?.kind === 'skill') {
    const journey = journeys.find((j) => j.id === aim.journeyId);
    if (!journey) return undefined;
    const steps = [...journey.steps, ...(journey.fork?.branches ?? []).flatMap((b) => b.steps)];
    const has = (id: string | undefined) => steps.some((s) => s.exerciseId === id);
    const week = new Set(stripDays(weekStart));
    const inWeek = (days: readonly string[]) => days.map((d) => d.slice(0, 10)).filter((d) => week.has(d));
    const done = new Set([
      ...inWeek(sets.filter((s) => has(s.exerciseId)).map((s) => s.at)),
      ...inWeek(sessions.filter((s) => s.status === 'done' && s.workout?.exerciseIds.some(has)).map((s) => s.start)),
    ]);
    const ahead = new Set(inWeek(snacks.filter((s) => has(s.exerciseId)).map((s) => s.on)));
    return { kind: 'skill', done: done.size, ahead: [...ahead].filter((d) => d >= today && !done.has(d)).length };
  }
  const goal = aim?.collectId && profile.collectGoals?.find((g) => g.id === aim.collectId);
  if (!goal) return undefined;
  const { done } = collectProgress(goal, collectInput(profile, today, { logs, sets, blocks: [] }));
  return { kind: 'number', done, target: goal.target };
}
