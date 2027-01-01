import type { TFunction } from 'i18next';

/**
 * The stops of a tour, each with a name and a picture: on "Entdecken" the rooms on the way to the goal, one for every
 * small goal (#384); under "Ich" a picture for every level (#205). Nothing here is stored.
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

/** The stop with a number from 1. The world tour is the last one and goes on: `concert` counts on from 1. */
export function tourStop(level: number): { stop: TourStop; index: number; concert?: number } {
  const last = TOUR_STOPS.length - 1;
  const index = Math.min(Math.max(1, level) - 1, last);
  return { stop: TOUR_STOPS[index]!, index, ...(index === last ? { concert: level - last } : {}) };
}

/** The name of the stop, with the number of the concert on the world tour. */
export function stopName(t: TFunction, level: number): string {
  const { stop, concert } = tourStop(level);
  const name = t(`tour.stops.${stop}`);
  return concert ? t('tour.concert', { name, n: concert }) : name;
}
