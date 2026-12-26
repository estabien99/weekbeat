import { HOME_GEAR, type Equipment, type Id, type Journey, type JourneyRun } from '../core/index.ts';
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

/** "Pick one for me": a journey not started yet that fits the equipment at home, never the one already shown. */
export function surpriseJourney(
  journeys: readonly Journey[],
  runs: readonly Pick<JourneyRun, 'journeyId'>[],
  gear: readonly Equipment[],
  shown: Id,
  random: () => number = Math.random,
): Journey | undefined {
  const open = journeys.filter((j) => j.id !== shown && !runs.some((r) => r.journeyId === j.id) && gearFits(j, gear));
  return open[Math.floor(random() * open.length)];
}
