import type { MergedSession } from '../model/merge.ts';
import { goalsOfWeek, sessionsAsked } from '../model/goals.ts';
import { hobbiesOfWeek } from '../model/hobbies.ts';
import type { Badge, Exercise, Id, IsoDate, PracticeSet } from '../model/types.ts';
import { isSeated, servesPart } from '../planner/aimParts.ts';
import { toIsoDate } from '../week.ts';
import { pausePeriods, weekHistory, type GameInput } from './state.ts';
import { WEEK_CHALLENGE_TUNING } from './tuning.ts';

/**
 * Three small challenges a week (#320): one the week's sessions bring anyway, one with short exercises and one for
 * recovery or something else than usual. All fit into the person's own weekly goal: only sessions that count for it
 * count here, and one that is left when the goal is reached may simply stay. Nothing is stored: which ones a week has
 * comes from its number and from what happened before it, so a past week never changes with a setting. A star stays,
 * a week without one is never mentioned.
 */
export const WEEK_CHALLENGES = {
  session: ['asPlanned', 'parts', 'sameDay', 'outside', 'kinds'],
  short: ['moves', 'days', 'newMove'],
  other: ['restDay', 'stretch', 'again'],
} as const;
export type WeekChallengeKind = keyof typeof WEEK_CHALLENGES;
export type WeekChallengeKey = (typeof WEEK_CHALLENGES)[WeekChallengeKind][number];

export interface WeekChallenge {
  key: WeekChallengeKey;
  kind: WeekChallengeKind;
  done: number;
  target: number;
  /** The day it was reached. */
  on?: IsoDate;
  /** The week's goal is reached and this one would take another session: it may stay. */
  rests?: true;
}

export interface ChallengeWeek {
  /** Monday, YYYY-MM-DD. */
  weekStart: IsoDate;
  challenges: WeekChallenge[];
}

export interface WeekChallengeInput extends Omit<GameInput, 'gameMode'> {
  /** Sets of anybody; the game picks this person's. */
  sets: readonly PracticeSet[];
  exercises: readonly Exercise[];
}

const DAY = 86_400_000;
const dayOf = (iso: string): IsoDate => iso.slice(0, 10);
const plus = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
/** Counts Mondays, so the turns go on over the end of a year. */
const weekNo = (monday: IsoDate): number => Math.round((Date.parse(`${monday}T00:00Z`) / DAY - 4) / 7);

/** How far a list of days with something new on them is: each entry is one step. */
const count = (days: readonly IsoDate[], target: number): Pick<WeekChallenge, 'done' | 'target' | 'on'> => ({
  done: Math.min(days.length, target),
  target,
  ...(days.length >= target ? { on: [...days].sort()[target - 1]! } : {}),
});

/** The first day of each different thing. */
function firsts<T>(items: readonly T[], what: (x: T) => string | undefined, when: (x: T) => IsoDate): IsoDate[] {
  const seen = new Map<string, IsoDate>();
  for (const x of items) {
    const key = what(x);
    const on = when(x);
    if (key !== undefined && (seen.get(key) ?? '9') > on) seen.set(key, on);
  }
  return [...seen.values()];
}

/** All weeks with their three challenges, oldest first; none for weeks that rested. */
export function weekChallenges(input: WeekChallengeInput): ChallengeWeek[] {
  const { profile, catalogue, rules, today } = input;
  const activities = new Map(catalogue.map((a) => [a.id, a]));
  const moves = new Map(input.exercises.map((e) => [e.id, e]));
  const planned = new Map(input.planned.map((s) => [s.id, s]));
  const pauses = pausePeriods(profile, today);
  const paused = (d: IsoDate) => pauses.some((p) => p.from <= d && d <= p.to);
  const logs = input.logs.filter((l) => l.profileId === profile.id && !l.mergedIntoId);
  const sets = input.sets
    .filter((s) => s.profileId === profile.id && !s.test && !paused(dayOf(s.at)))
    .sort((a, b) => a.at.localeCompare(b.at));
  /** From the first wheelchair sport on, or while one is among the hobbies; weeks before stay as they were (#373). */
  const firstSeated = logs
    .flatMap((l) => (isSeated(l.activityTypeId) ? [dayOf(l.start)] : []))
    .sort()
    .at(0);
  const activityOf = (s: MergedSession) => activities.get(s.primary.activityTypeId);
  const on = (s: MergedSession) => dayOf(s.primary.start);

  // Weeks with short exercises only have their stars too.
  const from = sets[0] && dayOf(sets[0].at);
  const { weeks } = weekHistory({ ...input, ...(from ? { from } : {}) });
  return weeks.flatMap((week): ChallengeWeek[] => {
    const { weekStart, counted } = week;
    const end = plus(weekStart, 7);
    if (week.status === 'paused') return [];
    const inWeek = (d: IsoDate) => d >= weekStart && d < end;
    // Sets are often noted twice a day; what counts is the exercise and the day.
    const own = sets.filter((s) => inWeek(dayOf(s.at)));
    const before = new Set(sets.filter((s) => dayOf(s.at) < weekStart).map((s) => s.exerciseId));
    const asked = Math.max(1, ...goalsOfWeek(profile, weekStart).map((g) => (g.length > 0 ? sessionsAsked(g) : 1)));

    // Sports from before that were not there for a while; what counts is what was known when the week began.
    const last = new Map<Id, IsoDate>();
    for (const l of logs) {
      const d = dayOf(l.start);
      if (!l.micro && d < weekStart && (last.get(l.activityTypeId) ?? '') < d) last.set(l.activityTypeId, d);
    }
    const since = plus(weekStart, -7 * WEEK_CHALLENGE_TUNING.againWeeks);
    const resting = new Set([...last].filter(([, d]) => d < since).map(([id]) => id));

    // What the last weeks had anyway: somebody who only rows is not asked for a second sport or for going out.
    const recent = weeks.filter((w) => w.weekStart < weekStart).slice(-WEEK_CHALLENGE_TUNING.recentWeeks);
    const known = recent.flatMap((w) => w.counted).flatMap((s) => activityOf(s) ?? []);
    const did = (id: 'endurance' | 'strength') => known.some((a) => servesPart({ id, target: 1 }, a, rules));
    const fitsFor = (seated: boolean): Partial<Record<WeekChallengeKey, boolean>> => ({
      parts: asked >= 2 && !seated && did('endurance') && did('strength'),
      kinds: asked >= 2 && new Set(known.map((a) => a.category)).size >= 2,
      outside: known.some((a) => a.setting === 'outdoor'),
      again: resting.size > 0,
      stretch: !seated,
    });
    const hobbies = hobbiesOfWeek(profile, weekStart);
    const seatedBy = (d: IsoDate, ids: readonly Id[]) =>
      (firstSeated !== undefined && firstSeated < d) || ids.some(isSeated);
    const [began, now] = [fitsFor(seatedBy(weekStart, hobbies.began)), fitsFor(seatedBy(end, hobbies.ended))];
    const state = (key: WeekChallengeKey): Pick<WeekChallenge, 'done' | 'target' | 'on'> => {
      const { targets } = WEEK_CHALLENGE_TUNING;
      switch (key) {
        case 'parts': {
          const has = (id: 'endurance' | 'strength') =>
            counted.filter((s) => {
              const a = activityOf(s);
              return a && servesPart({ id, target: 1 }, a, rules);
            });
          return count(
            [has('endurance')[0], has('strength')[0]].flatMap((s) => (s ? [on(s)] : [])),
            2,
          );
        }
        case 'outside':
          return count(counted.filter((s) => activityOf(s)?.setting === 'outdoor').map(on), 1);
        case 'kinds':
          return count(
            firsts(counted, (s) => activityOf(s)?.category, on),
            2,
          );
        case 'sameDay': {
          const active = new Set(own.map((s) => dayOf(s.at)));
          return count(
            counted.map(on).filter((d) => active.has(d)),
            1,
          );
        }
        case 'asPlanned':
          return count(
            counted
              .filter((s) =>
                s.logs.some((l) => {
                  const p = l.plannedSessionId ? planned.get(l.plannedSessionId) : undefined;
                  return p && dayOf(p.start) === on(s);
                }),
              )
              .map(on),
            Math.min(2, asked),
          );
        case 'moves':
          return count(
            firsts(
              own,
              (s) => s.exerciseId,
              (s) => dayOf(s.at),
            ),
            targets.moves,
          );
        case 'days':
          return count([...new Set(own.map((s) => dayOf(s.at)))], targets.days);
        case 'newMove':
          return count(
            own.filter((s) => s.exerciseId && !before.has(s.exerciseId)).map((s) => dayOf(s.at)),
            1,
          );
        case 'restDay': {
          const trained = new Set(logs.filter((l) => !l.micro).map((l) => dayOf(l.start)));
          return count(
            (profile.restDays ?? []).filter((d) => inWeek(d) && d < today && !trained.has(d) && !paused(d)),
            1,
          );
        }
        case 'stretch':
          return count(
            [
              ...counted.filter((s) => activityOf(s)?.category === 'mobility').map(on),
              ...own
                .filter((s) => s.exerciseId && moves.get(s.exerciseId)?.category === 'mobility')
                .map((s) => dayOf(s.at)),
            ],
            1,
          );
        case 'again':
          return count(counted.filter((s) => resting.has(s.primary.activityTypeId)).map(on), 1);
      }
    };
    const full = week.status === 'met';
    const challenges = (Object.keys(WEEK_CHALLENGES) as WeekChallengeKind[]).map((kind, i): WeekChallenge => {
      const turn = (fits: typeof now) => {
        const pool = (WEEK_CHALLENGES[kind] as readonly WeekChallengeKey[]).filter((k) => fits[k] !== false);
        const key = pool[(weekNo(weekStart) + i) % pool.length]!;
        return { key, ...state(key) };
      };
      // When a wheelchair sport comes or goes in the middle of a week, what was reached by then stays reached.
      const turns = [turn(began), turn(now)];
      const own = turns.filter((c) => c.on).sort((a, b) => a.on!.localeCompare(b.on!))[0] ?? turns[1]!;
      const takes = kind === 'session' || own.key === 'again';
      return { kind, ...own, ...(full && takes && !own.on ? { rests: true } : {}) };
    });
    return [{ weekStart, challenges }];
  });
}

/** Stars so far: one for every challenge that was reached. */
export const starsOf = (weeks: readonly ChallengeWeek[]): number =>
  weeks.reduce((n, w) => n + w.challenges.filter((c) => c.on).length, 0);

/** Badges for stars (`stars:<n>`) and for the first week with all three (`stars-week`); never taken away. */
export function starBadges(profileId: Id, weeks: readonly ChallengeWeek[]): Badge[] {
  const badge = (key: string, earnedAt: IsoDate): Badge => ({ id: `${profileId}:${key}`, profileId, key, earnedAt });
  const days = weeks.flatMap((w) => w.challenges.flatMap((c) => c.on ?? [])).sort();
  const all = weeks.find((w) => w.challenges.every((c) => c.on));
  return [
    ...WEEK_CHALLENGE_TUNING.badges.flatMap((n) => (days[n - 1] ? [badge(`stars:${n}`, days[n - 1]!)] : [])),
    ...(all
      ? [
          badge(
            'stars-week',
            all.challenges
              .map((c) => c.on!)
              .sort()
              .at(-1)!,
          ),
        ]
      : []),
  ];
}
