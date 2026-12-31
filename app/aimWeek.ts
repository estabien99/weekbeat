import {
  aimParts,
  collectProgress,
  forNumberIn,
  mergedSessions,
  numberPace,
  partStates,
  remixed,
  roundKm,
  servesPart,
  sessionOfPlanned,
  sessionsAsked,
  type AimPart,
  type AimPartState,
  type CollectGoal,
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

/** A session of the week, done or still planned. */
export interface WeekEntry {
  on: IsoDate;
  activityTypeId: Id;
  done: boolean;
  session?: PlannedSession;
}

/** A part of the goal in front with the sessions that bring it, in the order of the week. */
export interface AimPartWeek extends AimPartState {
  by: WeekEntry[];
  /** Too few, but the week has all the sessions the person wants: nothing to add. */
  full: boolean;
}

type Rest = [today: IsoDate, logs: readonly LoggedActivity[], planned: readonly PlannedSession[]];

const activityOf = (id: string) => activityCatalogue.find((a) => a.id === id);

/** What is done and what is still ahead in a week, one entry per session. */
export function entriesOf(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  logs: readonly LoggedActivity[],
  planned: readonly PlannedSession[],
): WeekEntry[] {
  const week = new Set(stripDays(weekStart));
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
  return [
    ...merged
      .filter((m) => week.has(m.primary.start.slice(0, 10)))
      .map((m) => {
        const session = own.find((s) => m.logs.some((l) => l.plannedSessionId === s.id));
        const { start, activityTypeId } = m.primary;
        return { on: start.slice(0, 10), activityTypeId, done: true, ...(session ? { session } : {}) };
      }),
    ...ahead.map((s) => ({
      on: s.start.slice(0, 10),
      activityTypeId: s.activityTypeId,
      done: false,
      session: s,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on));
}

const serves = (p: AimPart) => (e: WeekEntry) => {
  const a = activityOf(e.activityTypeId);
  return !!a && servesPart(p, a, knowledgeRules);
};

/** What the goal in front asks of the week and how it stands (#320), counted the way the planner counts. */
export function aimWeek(profile: Profile, weekStart: IsoDate, ...rest: Rest): AimPartWeek[] {
  const [, logs] = rest;
  const forNumber = forNumberIn(profile, weekStart, { logs, catalogue: activityCatalogue, rules: knowledgeRules });
  const parts = aimParts(remixed(profile, weekStart), activityCatalogue, knowledgeRules, forNumber);
  if (parts.length === 0) return [];
  const entries = entriesOf(profile, weekStart, ...rest);
  const known = entries.map((e) => ({ activity: activityOf(e.activityTypeId), done: e.done }));
  const full = entries.length >= sessionsAsked(remixed(profile, weekStart).goals);
  return partStates(parts, known, knowledgeRules).map((p) => ({
    ...p,
    by: entries.filter(serves(p)),
    full: full && p.done + p.planned < p.target,
  }));
}

/** What counts for a goal without parts: this week's practice days of a skill, or how far a number is. */
export type AimNow =
  | { kind: 'skill'; done: number; ahead: number; /** Taken out for now. */ rests: boolean }
  | {
      kind: 'number';
      goal: CollectGoal;
      done: number;
      /** What this week brought. */
      week: number;
      /** What each week up to its end would bring, as it stood when the week began; none without an end. */
      perWeek?: number;
    };

export function aimNow(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  { sets, sessions, snacks, logs, runs }: AimFacts & { snacks: readonly PlannedSnack[] },
): AimNow | undefined {
  const { aim } = profile;
  if (aim?.kind === 'skill')
    return aim.journeyId ? skillDays(aim.journeyId, weekStart, today, { sets, sessions, snacks, runs }) : undefined;
  const goal = aim?.collectId && profile.collectGoals?.find((g) => g.id === aim.collectId);
  if (!goal) return undefined;
  const at = (on: IsoDate, data: Pick<AimFacts, 'logs' | 'sets'>) => collectInput(profile, on, { ...data, blocks: [] });
  const { done } = collectProgress(goal, at(today, { logs, sets }));
  const before = {
    logs: logs.filter((l) => l.start < weekStart),
    sets: sets.filter((s) => s.at < weekStart),
  };
  const { done: earlier, state } = collectProgress(goal, at(today, before));
  const { perWeek } = numberPace(goal, at(weekStart, before), aim.until);
  return {
    kind: 'number',
    goal,
    done,
    week: roundKm(done - earlier),
    ...(perWeek !== undefined && state === 'running' ? { perWeek } : {}),
  };
}

/** Whether an exercise is a step of the journey. */
export const stepOf = (journeyId: Id | undefined): ((exerciseId: Id | undefined) => boolean) => {
  const journey = journeys.find((j) => j.id === journeyId);
  const steps = [...(journey?.steps ?? []), ...(journey?.fork?.branches ?? []).flatMap((b) => b.steps)];
  return (id) => steps.some((s) => s.exerciseId === id);
};

/** This week's practice days of a journey. */
export function skillDays(
  journeyId: Id,
  weekStart: IsoDate,
  today: IsoDate,
  { sets, sessions, snacks, runs }: Pick<AimFacts, 'sets' | 'sessions' | 'runs'> & { snacks: readonly PlannedSnack[] },
): Extract<AimNow, { kind: 'skill' }> | undefined {
  const journey = journeys.find((j) => j.id === journeyId);
  if (!journey) return undefined;
  const has = stepOf(journeyId);
  const week = new Set(stripDays(weekStart));
  const inWeek = (days: readonly string[]) => days.map((d) => d.slice(0, 10)).filter((d) => week.has(d));
  const done = new Set([
    ...inWeek(sets.filter((s) => has(s.exerciseId)).map((s) => s.at)),
    ...inWeek(sessions.filter((s) => s.status === 'done' && s.workout?.exerciseIds.some(has)).map((s) => s.start)),
  ]);
  const ahead = new Set(inWeek(snacks.filter((s) => has(s.exerciseId)).map((s) => s.on)));
  const rests = !!runs.find((r) => r.journeyId === journey.id)?.resting;
  return {
    kind: 'skill',
    rests,
    done: done.size,
    ahead: [...ahead].filter((d) => d >= today && !done.has(d)).length,
  };
}
