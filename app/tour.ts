/**
 * Your tour (#205): every level is a stop with a name and a picture. Only how levels look: points and levels come from
 * core/game, never go down, and nothing here is stored.
 */
export const TOUR_STOPS = [
  'rehearsal',
  'garage',
  'cellar',
  'town',
  'radio',
  'lake',
  'forest',
  'theatre',
  'hall',
  'stadium',
  'world',
] as const;
export type TourStop = (typeof TOUR_STOPS)[number];

/** The stop of a level. The world tour is the last one and goes on: `concert` counts its levels from 1. */
export function tourStop(level: number): { stop: TourStop; index: number; concert?: number } {
  const last = TOUR_STOPS.length - 1;
  const index = Math.min(Math.max(1, level) - 1, last);
  return { stop: TOUR_STOPS[index]!, index, ...(index === last ? { concert: level - last } : {}) };
}
