import type { Id, Journey, JourneyArea } from '../model/types.ts';

/** The weekly rhythm (core/paths) that carries a journey (#177): the one its fork asks for, else its area's. */
const RHYTHM_OF_AREA: Record<JourneyArea, Id> = {
  strength: 'strength-basics',
  balance: 'strength-basics',
  mobility: 'stay-flexible',
  endurance: 'active-150',
};

export const rhythmPathOf = (journey: Pick<Journey, 'area' | 'fork'>): Id =>
  journey.fork?.rhythm.pathId ?? RHYTHM_OF_AREA[journey.area];
