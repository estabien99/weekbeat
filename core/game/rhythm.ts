import type { Id, Journey, JourneyArea } from '../model/types.ts';
import { isSeated } from '../planner/aimParts.ts';

/** The weekly rhythm (core/paths) that carries a journey (#177): the one its fork asks for, else its area's. */
const RHYTHM_OF_AREA: Record<JourneyArea, Id> = {
  strength: 'strength-basics',
  balance: 'strength-basics',
  mobility: 'stay-flexible',
  endurance: 'active-150',
};

/** Done sitting: the sessions of every rhythm are made for standing, so none comes along (#398). */
const SEATED_JOURNEYS: ReadonlySet<Id> = new Set(['strong-seated']);

/** Journeys that mountain bikers start with their own rhythm; it holds the same weeks for the fork (#398). */
const RIDER_RHYTHM: Readonly<Record<Id, Id>> = { squat: 'mtb-balance' };

/** Undefined when none fits: for a journey done sitting, and for people with a wheelchair sport. */
export const rhythmPathOf = (
  journey: Pick<Journey, 'id' | 'area' | 'fork'>,
  hobbies: readonly Id[],
): Id | undefined => {
  if (SEATED_JOURNEYS.has(journey.id) || hobbies.some(isSeated)) return undefined;
  return (
    (hobbies.includes('mtb') ? RIDER_RHYTHM[journey.id] : undefined) ??
    journey.fork?.rhythm.pathId ??
    RHYTHM_OF_AREA[journey.area]
  );
};
