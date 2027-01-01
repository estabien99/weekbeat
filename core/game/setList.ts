import { collectProgress, type CollectInput } from '../collect/index.ts';
import { trainingFor, leadsTo } from '../model/bigGoal.ts';
import { goalsOfWeek, roundKm, sessionsAsked } from '../model/goals.ts';
import { distanceOf, mergedSessions, type MergedSession } from '../model/merge.ts';
import type { AimSong, CollectGoal, Id, IsoDate } from '../model/types.ts';
import { servesPart } from '../planner/aimParts.ts';
import { toIsoDate, weekOf } from '../week.ts';

/**
 * The set list (#347): a big goal is a concert, and its small goals are the songs. They are worked out from the
 * person's own amount and week, so somebody's first song is 10 km and somebody else's 100. Everything here is derived
 * from what was done. Songs plan nothing, ask for nothing beyond the goal itself and cannot be lost.
 */
export interface SongInput extends CollectInput {
  /** Day the goal counts from. */
  since: IsoDate;
  /** Steps of the skill that are met. */
  steps?: ReadonlySet<Id>;
}

export interface SongState {
  song: AimSong;
  done: number;
  target: number;
  finished: boolean;
}

const mondayOf = (d: string): IsoDate => toIsoDate(weekOf(new Date(`${d.slice(0, 10)}T12:00`))[0]!);

/** The sport of a song: rides at every pace and hikes of every length belong together. */
const about = (id: Id | undefined, { catalogue }: CollectInput): { activityTypeIds?: Id[] } =>
  id ? { activityTypeIds: catalogue.filter((a) => leadsTo({ activityTypeId: id }, a.id)).map((a) => a.id) } : {};

/** What a song that adds up counts, in the terms of the goals that add up. */
export function songGoal(song: AimSong, input: SongInput): CollectGoal | undefined {
  if (song.kind !== 'total') return undefined;
  const { id, target = 1, unit = 'sessions' } = song;
  if (unit === 'reps') return { id, kind: 'number', exerciseId: song.exerciseId ?? '', target, since: input.since };
  return { id, kind: 'total', unit, target, since: input.since, ...about(song.activityTypeId, input) };
}

/** How far each song is. Same inputs, same state. */
export function songStates(songs: readonly AimSong[], input: SongInput): SongState[] {
  const { profile, logs, since, today, catalogue, rules } = input;
  const sessions = mergedSessions(logs.filter((l) => l.profileId === profile.id)).filter(({ primary: p }) => {
    const on = p.start.slice(0, 10);
    return on >= since && on <= today;
  });
  const activity = (s: MergedSession) => catalogue.find((a) => a.id === s.primary.activityTypeId);
  const own = (song: AimSong) =>
    sessions.filter((s) => !song.activityTypeId || leadsTo({ activityTypeId: song.activityTypeId }, activity(s)?.id));
  const weeks = (song: AimSong): number => {
    const byWeek = new Map<IsoDate, MergedSession[]>();
    for (const s of own(song)) {
      const week = mondayOf(s.primary.start);
      byWeek.set(week, [...(byWeek.get(week) ?? []), s]);
    }
    const has = (list: MergedSession[], id: 'endurance' | 'strength') =>
      list.some((s) => {
        const a = activity(s);
        return !!a && servesPart({ id, target: 1 }, a, rules);
      });
    // No week asks for more than its own weekly goal did; a goal changed later leaves it alone (#374).
    const per = (week: IsoDate) =>
      Math.min(song.per ?? 1, ...goalsOfWeek(profile, week).map((g) => Math.max(1, sessionsAsked(g))));
    return [...byWeek].filter(([week, list]) =>
      song.both ? has(list, 'endurance') && has(list, 'strength') : list.length >= per(week),
    ).length;
  };
  return songs.map((song) => {
    const target = song.target ?? 1;
    const goal = songGoal(song, input);
    const done = goal
      ? collectProgress(goal, input).done
      : song.kind === 'once'
        ? Math.max(0, ...own(song).map((s) => distanceOf(s.logs) ?? 0))
        : song.kind === 'weeks'
          ? weeks(song)
          : Number(song.kind === 'step' ? !!input.steps?.has(song.stepId ?? '') : !!song.doneOn);
    return { song, done: Math.min(target, roundKm(done)), target, finished: done >= target };
  });
}

/** The song that plays now: the first one that is not finished. */
export const playing = (states: readonly SongState[]): SongState | undefined => states.find((s) => !s.finished);

/** What the suggestions go by, all of it the person's own. */
export interface SongBasis {
  /** Sessions of the weekly goal. */
  sessions: number;
  /** The sport the goal is about, and how many sessions of it a week it asks for. */
  sport?: { id: Id; perWeek: number };
  /** The number in front and how much of it is done. */
  number?: { goal: CollectGoal; done: number };
  /** A big day: the long outings on the way to it, in their order. */
  way?: readonly number[];
  /** A skill: the steps that are still ahead, in their order. */
  steps?: readonly Id[];
  /** The goal asks for endurance and strength. */
  both?: boolean;
  /** Weeks until the goal's day; none without one. */
  weeksLeft?: number;
}

/** Songs a suggestion has at most (a product choice): one plays, a few wait. */
export const SUGGESTED_SONGS = 4;
/** Shares of a number that make its songs; a year starts smaller, so the first one is done in weeks, not in months. */
const SHARES = [0.1, 0.25, 0.5, 0.75];
const YEAR_SHARES = [0.05, 0.15, 0.3, 0.5, 0.75];

/** Two figures are enough: 37.5 becomes 37, 125 becomes 120. */
const plain = (n: number): number => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1);
  return Math.max(1, Math.floor(n / step) * step);
};

export type NewSong = Omit<AimSong, 'id'>;

/** One from the front, one from the middle and the last. */
const spread = <T>(list: readonly T[], n: number): T[] =>
  list.length <= n
    ? [...list]
    : [...new Set(Array.from({ length: n }, (_, i) => Math.floor(((i + 1) * list.length) / n) - 1))].map(
        (i) => list[i]!,
      );

const partsOf = (number: NonNullable<SongBasis['number']>): NewSong[] => {
  const { goal, done } = number;
  const what: Omit<NewSong, 'target'> =
    goal.kind === 'number'
      ? { kind: 'total', unit: 'reps', exerciseId: goal.exerciseId }
      : {
          kind: 'total',
          unit: goal.unit,
          ...(goal.activityTypeIds?.[0] ? { activityTypeId: goal.activityTypeIds[0] } : {}),
        };
  const marks = [...new Set((goal.kind === 'year' ? YEAR_SHARES : SHARES).map((s) => plain(goal.target * s)))];
  return marks.filter((n) => n > done && n < goal.target).map((target) => ({ ...what, target }));
};

/**
 * Songs for a goal, from the person's own amounts (all product choices, no training rules): a number in parts, the way
 * to a big day as it is planned anyway, the steps of a skill, and otherwise their own week a few times over. `times`
 * makes the last kind longer, for an encore.
 */
export function suggestSongs(basis: SongBasis, times = 1): NewSong[] {
  const { sessions, sport, number, way, steps, both, weeksLeft = Infinity } = basis;
  const weeks = (target: number, per: number, more: Partial<NewSong> = {}): NewSong[] =>
    target <= weeksLeft ? [{ kind: 'weeks', target, ...(more.both ? {} : { per }), ...more }] : [];
  const sum = (target: number, activityTypeId?: Id): NewSong => ({
    kind: 'total',
    unit: 'sessions',
    target,
    ...(activityTypeId ? { activityTypeId } : {}),
  });
  if (steps) return spread(steps, SUGGESTED_SONGS).map((stepId) => ({ kind: 'step', stepId }));
  if (number) {
    const parts = partsOf(number);
    // A few good weeks between the first mark and the next.
    // Repetitions come without sessions.
    const steady =
      number.goal.kind === 'number'
        ? []
        : sport
          ? weeks(3, Math.max(1, sport.perWeek), { activityTypeId: sport.id })
          : weeks(3, sessions);
    return [...parts.slice(0, 1), ...steady, ...parts.slice(1)].slice(0, SUGGESTED_SONGS);
  }
  if (way?.length && sport) {
    const longer = way.filter((km, i) => km > Math.max(0, ...way.slice(0, i)));
    const long = spread(longer, 3).map((target): NewSong => ({ kind: 'once', target, activityTypeId: sport.id }));
    return [
      ...long.slice(0, 1),
      ...weeks(3, Math.max(1, sport.perWeek), { activityTypeId: sport.id }),
      ...long.slice(1),
    ];
  }
  const good = (n: number) =>
    sport
      ? weeks(n * times, sport.perWeek, { activityTypeId: sport.id })
      : weeks(n * times, sessions, both ? { both: true } : {});
  const count = (n: number) =>
    n * times <= weeksLeft ? [sum(n * times * (sport?.perWeek ?? sessions), sport?.id)] : [];
  // A sport starts with its first sessions, everything else with one good week.
  return sport
    ? [...count(2), ...good(3), ...count(8), ...good(12)]
    : [...good(1), ...count(3), ...good(4), ...count(8)];
}

const key = (s: NewSong) =>
  [s.kind, s.target, s.unit, s.activityTypeId, s.exerciseId, s.per, s.both, s.stepId, s.text].join('|');

/**
 * The set list after the goal has changed, or for an encore: finished songs and the person's own ones stay as they are,
 * the others ahead are worked out anew. When it gets too long, the songs played first leave; what they counted stays.
 */
export function renewSongs(
  states: readonly SongState[],
  fresh: readonly NewSong[],
  newId: () => Id,
  most: number,
): AimSong[] {
  const finished = states.filter((s) => s.finished).map((s) => s.song);
  const mine = states.filter((s) => !s.finished && s.song.mine).map((s) => s.song);
  const known = new Set([...finished, ...mine].map(key));
  const next = fresh.filter((s) => !known.has(key(s))).map((s): AimSong => ({ id: newId(), ...s }));
  const room = most - mine.length - Math.min(next.length, SUGGESTED_SONGS);
  const played = room > 0 ? finished.slice(-room) : [];
  return [...played, ...next.slice(0, most - mine.length - played.length), ...mine];
}

/** The sport a song's sessions are planned as. */
export const songSport = (song: AimSong): Id | undefined =>
  song.activityTypeId && trainingFor({ activityTypeId: song.activityTypeId });
