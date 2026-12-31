import {
  goalCovers,
  leadsTo,
  mergedSessions,
  sessionOfPlanned,
  servesPart,
  type AimPart,
  type Id,
  type IsoDate,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { leadingAim } from './aim.ts';
import { aimWeek, entriesOf, type WeekEntry } from './aimWeek.ts';
import { hasDistance } from './distance.ts';
import { sameFamily } from './families.ts';
import { restingCheck } from './resting.ts';

/** What a record can bring (#339). Only the first two can be asked for by a goal, each with a source for its number. */
export const EFFECTS = ['endurance', 'strength', 'mobility', 'skill', 'fun'] as const;
export type Effect = (typeof EFFECTS)[number];

/** Flexibility with a source: `stretch-flexibility-dose` for stretching, `yoga-weekly-beginners` for yoga. */
const MOBILITY: ReadonlySet<Id> = new Set(['stretching', 'yoga', 'power-yoga']);

/** What a session of the activity brings this person. "Fun" is their own list: they picked it because they like it. */
export function bringsOf(profile: Pick<Profile, 'hobbies'>, activityTypeId: Id): Effect[] {
  const activity = activityCatalogue.find((a) => a.id === activityTypeId);
  if (!activity) return [];
  const serves = (id: AimPart['id']) => servesPart({ id, target: 1 }, activity, knowledgeRules);
  return EFFECTS.filter((e) => {
    if (e === 'mobility') return MOBILITY.has(activity.id);
    if (e === 'skill') return false;
    return e === 'fun' ? profile.hobbies.some((h) => sameFamily(h, activity.id)) : serves(e);
  });
}

/** One bar of the week. Without a `target` nothing is asked for, so nothing can be missing. */
export interface WeekBar {
  id: Effect | 'sport';
  /** `sport`: which one. */
  activityTypeId?: Id;
  /** `strength` next to a climbing goal: climbing itself is no answer to it. */
  besides?: AimPart['besides'];
  done: number;
  planned: number;
  target?: number;
  /** Too few, but the week has all the sessions the person wants. */
  full: boolean;
  by: WeekEntry[];
}

export type BarState = 'done' | 'planned' | 'missing' | 'open' | 'full' | 'extra';

/** The bars of a week: first what the goal in front asks for, then what else is there. */
export function weekBars(
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
  {
    logs,
    sessions,
    skill,
  }: {
    logs: readonly LoggedActivity[];
    sessions: readonly PlannedSession[];
    skill?: { done: number; ahead: number } | undefined;
  },
): WeekBar[] {
  const asked: WeekBar[] = aimWeek(profile, weekStart, today, logs, sessions);
  const entries = entriesOf(profile, weekStart, today, logs, sessions);
  const others = EFFECTS.filter((e) => !asked.some((b) => b.id === e)).map((id): WeekBar => {
    if (id === 'skill') return { id, done: skill?.done ?? 0, planned: skill?.ahead ?? 0, full: false, by: [] };
    const by = entries.filter((e) => bringsOf(profile, e.activityTypeId).includes(id));
    const done = by.filter((e) => e.done).length;
    return { id, done, planned: by.length - done, full: false, by };
  });
  return [...asked, ...others.filter((b) => b.done + b.planned > 0)];
}

/** The one thing named as missing: the first the goal asks for that the week has too little of and room for. */
export const gapOf = (bars: readonly WeekBar[]): WeekBar | undefined =>
  bars.find((b) => b.target !== undefined && !b.full && b.done + b.planned < b.target);

export function barState(bar: WeekBar, gap: WeekBar | undefined): BarState {
  if (bar.target === undefined) return 'extra';
  if (bar.done >= bar.target) return 'done';
  if (bar.done + bar.planned >= bar.target) return 'planned';
  if (bar.full) return 'full';
  return bar === gap ? 'missing' : 'open';
}

/** Whether a session of the activity counts for what a bar asks for. */
export const serves = (b: WeekBar, activityTypeId: Id): boolean => {
  const activity = activityCatalogue.find((a) => a.id === activityTypeId);
  return (
    !!activity &&
    b.target !== undefined &&
    servesPart({ ...b, id: b.id as AimPart['id'], target: b.target }, activity, knowledgeRules)
  );
};

/** Hikes lead to a tour, and rides at every pace to a ride. */
const isWay = (to: Id | undefined, activityTypeId: Id) => !!to && leadsTo({ activityTypeId: to }, activityTypeId);

/**
 * Whether a session of the activity helps the goal in front: what a bar asks for, the sport of the big day, or what a
 * number counts.
 */
export function helpsGoal(profile: Profile, bars: readonly WeekBar[], activityTypeId: Id): boolean {
  if (bars.some((b) => serves(b, activityTypeId))) return true;
  const aim = leadingAim(profile);
  if (aim?.kind === 'day') return isWay(aim.bigGoal?.activityTypeId ?? aim.activityTypeId, activityTypeId);
  const number = aim?.kind === 'number' && profile.collectGoals?.find((g) => g.id === aim.collectId);
  if (!number || number.kind === 'number') return false;
  return (
    goalCovers(
      number,
      activityCatalogue.find((a) => a.id === activityTypeId),
    ) &&
    (number.unit !== 'km' || hasDistance(activityTypeId))
  );
}

/** Perhaps it is not missing at all: a session of the week that is over, would fill the gap and has no answer yet. */
export function unsureOf(
  gap: WeekBar,
  sessions: readonly PlannedSession[],
  logs: readonly LoggedActivity[],
  profile: Profile,
  weekStart: IsoDate,
  today: IsoDate,
): PlannedSession | undefined {
  const own = sessions.filter((s) => s.profileId === profile.id && s.start >= weekStart && s.start < today);
  const rests = restingCheck(profile, today);
  const merged = mergedSessions(
    logs.filter((l) => l.profileId === profile.id),
    own,
  );
  return own
    .filter(
      (s) => s.status === 'accepted' && !sessionOfPlanned(merged, s.id) && !rests(s) && serves(gap, s.activityTypeId),
    )
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}
