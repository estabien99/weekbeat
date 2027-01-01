import { bigGoalOf, leadsTo } from '../model/bigGoal.ts';
import { sessionsAsked } from '../model/goals.ts';
import { OWN_WHY, isAppointment } from '../model/sessions.ts';
import type { ActivityType, Id, IsoDateTime, PlannedSession } from '../model/types.ts';
import { aimParts, partStates, servesPart, type AimPartState } from './aimParts.ts';
import { normalize } from './plan.ts';
import { otherDays, replan } from './replan.ts';
import { progress } from './score.ts';
import { dayIndexOf, minuteOfWeek } from './time.ts';
import type { PlanInput } from './types.ts';
import { buildWeek, type Done, type ProfileWeek } from './week.ts';

/**
 * Something came up that the plan did not have: a spontaneous session for later, or one that is done already. This says
 * what could change for it in the rest of the week. It only offers, the person picks, and "leave it all" is always one
 * of the answers. No offer goes above the person's own weekly goal or leaves the goal in front with less than it had.
 */

/** Something much shorter than a planned session does not stand in for it (a product choice, as in `now.ts`). */
const ENOUGH_OF_IT = 0.5;

/** Why a planned session can give way: it is the same sport, on the same day, brings the same, or is simply one more. */
export type FitReason = 'twin' | 'same' | 'day' | 'part' | 'goal';

export type FitOffer =
  | {
      kind: 'instead';
      session: PlannedSession;
      reason: FitReason;
      part?: AimPartState['id'];
      /** It is one for the goal in front and the new one is not: fine for the week, but never what Weekbeat suggests. */
      costs?: true;
    }
  | { kind: 'move'; session: PlannedSession; to: PlannedSession }
  /** The same sport was planned for another day: that one is done with, and the day's session takes its place. */
  | { kind: 'swap'; session: PlannedSession; to: PlannedSession; drops: PlannedSession };

export interface FitIn {
  /** Best first; empty when the week works as it is. */
  offers: FitOffer[];
  /** The first offer is worth suggesting; without it, leaving everything as it is comes first. */
  suggest: boolean;
  /** It came up on this weekday in the last weeks too, so there is nothing to ask. */
  usual: boolean;
  /** Sessions of the week with the new one, and how many the person wants. */
  sessions: number;
  goal: number;
}

export function fitIn(
  raw: PlanInput,
  req: {
    profileId: Id;
    /** The planned session or the log that came on top. */
    addedId: Id;
    now: IsoDateTime;
    /** Kinds that are the same for the person. */
    same?: (a: Id, b: Id) => boolean;
    /** Whether a session is what the goal in front is about: its sport, or a workout with a step of its skill. */
    helps?: (s: Pick<PlannedSession, 'activityTypeId' | 'workout'>) => boolean;
  },
): FitIn | undefined {
  const input = normalize(raw);
  const own = input.profiles.find((p) => p.id === req.profileId);
  const added = input.anchors.find((s) => s.id === req.addedId) ?? input.logs.find((l) => l.id === req.addedId);
  const activity = input.catalogue.find((a) => a.id === added?.activityTypeId);
  if (!own || !added || !activity) return undefined;
  const same = req.same ?? ((a, b) => a === b);
  const weekWith = (left: (s: { id: Id; mergedIntoId?: Id }) => boolean): ProfileWeek =>
    buildWeek(own, { ...input, anchors: input.anchors.filter(left), logs: input.logs.filter(left) });
  const now = weekWith(() => true);
  const before = weekWith((s) => s.id !== added.id && s.mergedIntoId !== added.id);
  const parts = (week: ProfileWeek) =>
    partStates(
      aimParts(week.profile, input.catalogue, input.rules, week.forNumber),
      week.done.map((d) => ({ activity: d.activity, done: false })),
      input.rules,
    );
  /** Every goal and every part of the goal in front stands at least as well as before, or has all it asks for. */
  const noWorse = (after: Done[]) => {
    const week = { ...now, done: after };
    const old = parts(before);
    return (
      own.goals.every((g) => progress(g, after) >= Math.min(g.target, progress(g, before.done))) &&
      parts(week).every((p, i) => p.planned >= Math.min(p.target, old[i]?.planned ?? 0))
    );
  };
  const over = own.goals.some(
    (g) =>
      g.kind === 'sessions' && progress(g, now.done) > g.target && progress(g, now.done) > progress(g, before.done),
  );
  const day = (iso: string) => dayIndexOf(minuteOfWeek(iso, input.weekStart));
  const big = bigGoalOf(own, input.weekStart);
  const helps = req.helps ?? ((s: { activityTypeId: Id }) => !!big && leadsTo(big, s.activityTypeId));
  // For "fitter" the parts say it all; a goal about one sport or skill gets no better by one session less of it.
  const costs = (s: PlannedSession) => own.aim?.kind !== 'fitter' && helps(s) && !helps(added);
  const bound = (s: PlannedSession) =>
    isAppointment(s) || !!s.withProfileIds?.length || s.id.startsWith('fixed:') || s.effort === 'long';

  const coming = input.anchors.filter(
    (s) =>
      s.profileId === own.id &&
      s.id !== added.id &&
      s.status === 'accepted' &&
      s.start > req.now &&
      day(s.start) >= 0 &&
      day(s.start) < 7 &&
      !bound(s),
  );
  const partOf = (a: ActivityType | undefined) =>
    a && parts(now).find((p) => servesPart(p, activity, input.rules) && servesPart(p, a, input.rules))?.id;
  const reasonFor = (s: PlannedSession): FitReason => {
    if (same(s.activityTypeId, added.activityTypeId)) return day(s.start) === day(added.start) ? 'twin' : 'same';
    if (partOf(input.catalogue.find((a) => a.id === s.activityTypeId))) return 'part';
    return day(s.start) === day(added.start) ? 'day' : 'goal';
  };
  const ORDER: FitReason[] = ['twin', 'same', 'part', 'day', 'goal'];
  const alike = (r: FitReason) => r === 'same' || r === 'twin';
  const instead = coming
    .filter((s) => added.durationMin >= s.durationMin * ENOUGH_OF_IT)
    .map((s) => ({ s, reason: reasonFor(s) }))
    .filter(({ s, reason }) => over || reason === 'same' || reason === 'twin' || day(s.start) === day(added.start))
    .filter(({ s }) => noWorse(weekWith((x) => x.id !== s.id).done))
    .sort(
      (a, b) =>
        Number(costs(a.s)) - Number(costs(b.s)) ||
        Number(alike(b.reason)) - Number(alike(a.reason)) ||
        Number(day(b.s.start) === day(added.start)) - Number(day(a.s.start) === day(added.start)) ||
        ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason) ||
        Math.abs(day(a.s.start) - day(added.start)) - Math.abs(day(b.s.start) - day(added.start)) ||
        a.s.start.localeCompare(b.s.start),
    )
    .map(({ s, reason }): FitOffer => {
      const part = partOf(input.catalogue.find((a) => a.id === s.activityTypeId));
      return {
        kind: 'instead',
        session: s,
        reason,
        ...(part ? { part } : {}),
        ...(costs(s) ? { costs: true as const } : {}),
      };
    });

  // Two on one day: the planned one can go to a day that is still free, or to the one that has just become free.
  const taken = new Set(now.done.map((d) => dayIndexOf(d.start)));
  const there = coming.filter((s) => day(s.start) === day(added.start));
  const today = day(req.now);
  const slotFor = (s: PlannedSession, from: PlanInput, fits: (d: number) => boolean): PlannedSession | undefined => {
    const ask = { sessionId: s.id, notBefore: req.now, maxSlots: 7 };
    const usualTimes = replan(from, ask).flatMap((o) => (o.kind === 'new-slot' ? [o.session] : []));
    // Outside the usual times not today any more: that is over soon.
    const others = otherDays(from, ask).flatMap((o) => (day(o.session.start) > today ? [o.session] : []));
    return [...usualTimes, ...others].find((x) => fits(day(x.start)));
  };
  const moves = there.flatMap((s): FitOffer[] => {
    const to = slotFor(s, raw, (d) => !taken.has(d));
    return to ? [{ kind: 'move', session: s, to }] : [];
  });
  const twin = instead.find((o) => o.kind === 'instead' && o.reason === 'same');
  const swaps = twin
    ? there.slice(0, 1).flatMap((s): FitOffer[] => {
        const without = { ...raw, anchors: raw.anchors.filter((x) => x.id !== twin.session.id) };
        const to = slotFor(s, without, (d) => d === day(twin.session.start));
        return to ? [{ kind: 'swap', session: s, to, drops: twin.session }] : [];
      })
    : [];
  // While the goal has room, both count: moving comes first. Above it, the planned one can go.
  const good = instead.filter((o) => o.kind === 'instead' && !o.costs);
  const twins = good.filter((o) => o.kind === 'instead' && alike(o.reason));
  const others = good.filter((o) => !twins.includes(o));
  const rest = instead.filter((o) => !good.includes(o));
  const offers = over
    ? [...swaps, ...twins, ...others, ...moves, ...rest]
    : [...swaps, ...twins, ...moves, ...others, ...rest];
  const first = offers[0];
  return {
    offers,
    suggest: !!first && !(first.kind === 'instead' && first.costs),
    usual: usually(input, own.id, added),
    sessions: now.done.length,
    goal: sessionsAsked(own.goals),
  };
}

/** Weeks in a row that make something unplanned usual (a product choice). */
const USUAL_WEEKS = 2;

/** The person did the same on this weekday in each of the last weeks, without Weekbeat having planned it. */
function usually(input: PlanInput, profileId: Id, added: { activityTypeId: Id; start: string }): boolean {
  const planned = new Map(input.anchors.map((s) => [s.id, s]));
  const at = minuteOfWeek(added.start, input.weekStart);
  return Array.from({ length: USUAL_WEEKS }, (_, i) => dayIndexOf(at) - 7 * (i + 1)).every((d) =>
    input.logs.some((l) => {
      const s = l.plannedSessionId ? planned.get(l.plannedSessionId) : undefined;
      return (
        l.profileId === profileId &&
        l.activityTypeId === added.activityTypeId &&
        dayIndexOf(minuteOfWeek(l.start, input.weekStart)) === d &&
        (!s || s.why.de === OWN_WHY.de)
      );
    }),
  );
}
