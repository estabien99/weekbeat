import { HOME_GEAR, inPool, type Equipment, type Id, type Journey, type JourneyRun } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';

/** Shown before the person chose anything: needs nothing but the floor. */
export const FIRST_JOURNEY = 'bridge';

const allSteps = (j: Journey) => [...j.steps, ...(j.fork?.branches ?? []).flatMap((b) => b.steps)];

/** Whether the household has everything the journey's steps use; chairs, walls and mats are taken as there. */
export function gearFits(journey: Journey, gear: readonly Equipment[]): boolean {
  const asked: readonly Equipment[] = [...HOME_GEAR, 'jumpRope'];
  return allSteps(journey).every((s) =>
    exerciseLibrary.find((e) => e.id === s.exerciseId)!.equipment.every((g) => !asked.includes(g) || gear.includes(g)),
  );
}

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
/** For everyone else: something for strength, for winding down and for balance, with nothing but the floor. */
const FOR_ALL: readonly Id[] = ['push-up', 'evening', 'sure-footed', FIRST_JOURNEY, 'plank', 'deep-squat'];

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
  const forSports = [...new Set(hobbies.flatMap((h) => FOR_SPORT[h] ?? []))].slice(0, count - 1);
  const ids = new Set([...forSports, ...FOR_ALL, ...(others ? journeys.map((j) => j.id) : [])]);
  return [...ids]
    .flatMap((id) => journeys.find((j) => j.id === id) ?? [])
    .filter((j) => !runs.some((r) => r.journeyId === j.id) && gearFits(j, gear))
    .slice(0, count);
}
