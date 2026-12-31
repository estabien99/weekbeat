import {
  HOME_GEAR,
  inPool,
  type ActivityCategory,
  type Equipment,
  type Id,
  type Journey,
  type JourneyRun,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** Shown before the person chose anything: needs nothing but the floor. */
export const FIRST_JOURNEY = 'bridge';

const allSteps = (j: Journey) => [...j.steps, ...(j.fork?.branches ?? []).flatMap((b) => b.steps)];

/** What the journey's steps use and the household does not have; chairs, walls and mats are taken as there. */
export function missingGear(journey: Journey, gear: readonly Equipment[]): Equipment[] {
  const asked: readonly Equipment[] = [...HOME_GEAR, 'jumpRope'];
  const used = allSteps(journey).flatMap((s) => exerciseLibrary.find((e) => e.id === s.exerciseId)!.equipment);
  return [...new Set(used)].filter((g) => asked.includes(g) && !gear.includes(g));
}
export const gearFits = (journey: Journey, gear: readonly Equipment[]): boolean =>
  missingGear(journey, gear).length === 0;

/** Learned at the pool, not at home. */
export const poolJourney = (journey: Journey): boolean =>
  allSteps(journey).some((s) => inPool(exerciseLibrary.find((e) => e.id === s.exerciseId)));

/** "Pick one for me": a journey not started yet that fits the equipment at home, never the one already shown. */
export function surpriseJourney(
  journeys: readonly Journey[],
  runs: readonly Pick<JourneyRun, 'journeyId'>[],
  gear: readonly Equipment[],
  shown: Id,
  random: () => number = Math.random,
): Journey | undefined {
  const open = journeys.filter(
    (j) => j.id !== shown && !poolJourney(j) && !runs.some((r) => r.journeyId === j.id) && gearFits(j, gear),
  );
  return open[Math.floor(random() * open.length)];
}

/** Sports that have a journey made for them; the pick is ours, the journeys' own texts name the sport. */
const FOR_SPORT: Readonly<Record<string, Id>> = {
  mtb: 'out-of-the-saddle',
  cycling: 'out-of-the-saddle',
  'cycling-easy': 'out-of-the-saddle',
  hiking: 'sure-footed',
  'day-hike': 'sure-footed',
  trekking: 'mountain-legs',
  'trail-running': 'sure-footed',
  bouldering: 'climbing-grip',
  'sport-climbing': 'climbing-grip',
  'swimming-laps': 'swimming',
  'swimming-open-water': 'swimming',
  boxing: 'round-one',
  kickboxing: 'round-one',
};
/** What goes with a kind of sport, for those without a journey of their own and as the next ones (#288). */
const FOR_KIND: Partial<Record<ActivityCategory, readonly Id[]>> = {
  cycling: ['trunk', 'plank'],
  climbing: ['hang', 'pull-up'],
  swimming: ['trunk', 'shoulders-back'],
  water: ['trunk', 'shoulders-back'],
  mobility: ['bridge', 'deep-squat'],
  strength: ['deep-squat', 'l-sit'],
  hiit: ['round-one', 'trunk'],
  endurance: ['sure-footed', 'bridge'],
  combat: ['round-one', 'trunk'],
  dance: ['deep-squat', 'one-leg-balance'],
  ball: ['sure-footed', 'trunk'],
  snow: ['mountain-legs', 'sure-footed'],
};
/** For everyone else: something for winding down, for strength and for balance, with nothing but the floor. */
const FOR_ALL: readonly Id[] = ['evening', FIRST_JOURNEY, 'push-up', 'sure-footed', 'plank', 'deep-squat'];

/** Done sitting in a wheelchair. */
export const seated = (id: Id): boolean => /wheel(chair|ing)|handbike/.test(id);

/** The skill that is made for sitting (#354). */
export const SEATED_JOURNEY = 'strong-seated';

/** What goes with the person's sports: a journey made for one first, then what goes with its kind, in turns. */
export function journeysFor(hobbies: readonly Id[]): Id[] {
  const kinds = hobbies
    .filter((h) => !seated(h))
    .map((h) => {
      const category = activityCatalogue.find((a) => a.id === h)?.category;
      return (category && FOR_KIND[category]) ?? [];
    });
  return [
    ...new Set([
      ...(hobbies.some(seated) ? [SEATED_JOURNEY] : []),
      ...hobbies.flatMap((h) => FOR_SPORT[h] ?? []),
      ...[0, 1].flatMap((i) => kinds.flatMap((k) => k[i] ?? [])),
    ]),
  ];
}

/** The few journeys shown first (#220): what goes with the person's sports, then easy ones, never one already started. */
export function suggestJourneys(
  journeys: readonly Journey[],
  runs: readonly Pick<JourneyRun, 'journeyId'>[],
  gear: readonly Equipment[],
  hobbies: readonly Id[],
  count = 3,
  /** Go on with all others once these run out. */
  others = false,
): Journey[] {
  const open = (id: Id) => {
    const j = journeys.find((x) => x.id === id);
    return !!j && !runs.some((r) => r.journeyId === id) && gearFits(j, gear);
  };
  // Room for one of the easy ones, so it never is all about one sport.
  const forSports = journeysFor(hobbies)
    .filter(open)
    .slice(0, count - 1);
  const ids = new Set([...forSports, ...FOR_ALL, ...(others ? journeys.map((j) => j.id) : [])]);
  return [...ids]
    .filter(open)
    .slice(0, count)
    .map((id) => journeys.find((j) => j.id === id)!);
}
