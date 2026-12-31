import { adultWeeklyTarget } from '../knowledge.ts';
import { leadsTo, trainingFor } from '../model/bigGoal.ts';
import { isMix, sessionsAsked } from '../model/goals.ts';
import type { ActivityType, Id, KnowledgeRule, Profile } from '../model/types.ts';

/**
 * What the goal in front asks of a week (#320), so the plan, its reasons and the pages speak about the same thing.
 * "Fitter werden" is endurance and strength, the two halves of the WHO rule; a sport to get better at is that sport
 * itself. A number about one sport asks for as many sessions as its amount needs, a big day without a distance for one,
 * and so does a skill that is learned in the pool (#347). The parts always fit into the person's own weekly goal and
 * leave room for what they simply like.
 */
export type AimPartId = 'endurance' | 'strength' | 'sport';

export interface AimPart {
  id: AimPartId;
  /** Sessions a week; never more than half of the person's own goal, except for the one sport. */
  target: number;
  /** `sport`: which one. */
  activityTypeId?: Id;
}

/** Strengthening although their kind is another one: `nhs-yoga-pilates-strengthening`, and lifting a weight. */
const ALSO_STRENGTH: ReadonlySet<Id> = new Set(['yoga', 'power-yoga', 'pilates', 'tai-chi', 'kettlebell']);
/** Kinds that are no endurance, however hard they are. */
const NO_ENDURANCE: ReadonlySet<string> = new Set(['strength', 'mobility', 'climbing']);

/** Done sitting in a wheelchair: the built-in workouts and walks are not made for that. */
export const isSeated = (activityId: Id): boolean => /wheel(chair|ing)|handbike/.test(activityId);

/** Whether a session of the activity is one of the part. */
export function servesPart(part: AimPart, a: ActivityType, rules: readonly KnowledgeRule[]): boolean {
  if (part.id === 'sport') return leadsTo({ activityTypeId: part.activityTypeId! }, a.id);
  if (part.id === 'strength') return a.category === 'strength' || ALSO_STRENGTH.has(a.id);
  const bands = rules.flatMap((r) => (r.part === 'intensity' ? [r.data] : []))[0];
  return !!bands && a.met >= bands.moderateFromMet && !NO_ENDURANCE.has(a.category);
}

/** The one sport the goal in front is about, and how many sessions of it a week it wants. */
export function leadingSport(
  { aim, bigGoal, collectGoals }: Profile,
  forNumber: number,
): { id: Id; wants: number } | undefined {
  // Hikes lead to a trek, which Weekbeat never plans itself.
  const id = aim?.activityTypeId && trainingFor({ activityTypeId: aim.activityTypeId });
  if (aim?.kind === 'sport' && id) return { id, wants: Infinity };
  // With a distance the way to it plans the sessions.
  if (((aim?.kind === 'day' && !bigGoal) || aim?.kind === 'skill') && id) return { id, wants: 1 };
  const number = aim?.kind === 'number' ? collectGoals?.find((g) => g.id === aim.collectId) : undefined;
  const about = number && number.kind !== 'number' ? number.activityTypeIds?.[0] : undefined;
  return about ? { id: about, wants: forNumber } : undefined;
}

/** The parts of the week for the goal in front; none where the person's own goals say it more exactly. */
export function aimParts(
  profile: Profile,
  catalogue: readonly ActivityType[],
  rules: readonly KnowledgeRule[],
  /** `number`: sessions its amount needs in a week, see `sessionsForNumber`. */
  forNumber = 1,
): AimPart[] {
  const { aim, goals } = profile;
  if (!aim || isMix(goals) || goals.length === 0) return [];
  const sessions = sessionsAsked(goals);
  const amount = (id: Id) => profile.activityMix?.find((m) => m.activityTypeId === id)?.amount;
  const sport = leadingSport(profile, forNumber);
  if (sport) {
    const { id, wants } = sport;
    // Their own "less" or "not right now" stands.
    if (['less', 'off'].includes(amount(id) ?? '') || wants < 1) return [];
    // Weekbeat never plans a handball training: only the person's own dates bring it, so it asks for no more of them.
    const own = profile.fixedDates?.filter((f) => f.activityTypeId === id).length ?? 0;
    const most = catalogue.find((a) => a.id === id)?.suggest === 'never' ? Math.max(1, own) : sessions;
    return [{ id: 'sport', target: Math.min(wants, most, Math.ceil(sessions / 2)), activityTypeId: id }];
  }
  const days = adultWeeklyTarget(rules)?.strengthDaysMin;
  const target = Math.min(days ?? 0, Math.floor(sessions / 2));
  if (aim.kind !== 'fitter' || target === 0) return [];
  const liked = catalogue.filter((a) => profile.hobbies.includes(a.id) && amount(a.id) !== 'off');
  const parts: AimPart[] = [
    { id: 'endurance', target },
    { id: 'strength', target },
  ];
  // Nobody is asked for a kind of training that is not made for them, or that they said "not right now" to.
  const only = liked.some((a) => isSeated(a.id));
  const declined = catalogue.filter((a) => amount(a.id) === 'off');
  const serves = (p: AimPart) => (a: ActivityType) => servesPart(p, a, rules);
  return parts.filter((p) => liked.some(serves(p)) || (!only && !declined.some(serves(p))));
}

export interface AimPartState extends AimPart {
  done: number;
  planned: number;
}

/** How the parts stand with these sessions; one session can serve both. */
export const partStates = (
  parts: readonly AimPart[],
  sessions: readonly { activity: ActivityType | undefined; done: boolean }[],
  rules: readonly KnowledgeRule[],
): AimPartState[] =>
  parts.map((p) => {
    const own = sessions.filter((s) => s.activity && servesPart(p, s.activity, rules));
    const done = own.filter((s) => s.done).length;
    return { ...p, done, planned: own.length - done };
  });

/** The parts that still have too few sessions, planned ones included. */
export const openParts = (states: readonly AimPartState[]): AimPartState[] =>
  states.filter((p) => p.done + p.planned < p.target);
