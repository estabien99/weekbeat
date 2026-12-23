import type { ActivityType, Place } from '../model/types.ts';

/**
 * Breaks at work (#134): only what is close by and short enough. A place counts when the person said how far it is
 * from work; without a place, only what can start right there.
 */

/** Minutes to a place, one way: from work in a work break, else from home. */
export function travelTo(place: Place | undefined, workBreak: boolean | undefined): number {
  return (workBreak ? place?.fromWorkMin : place?.travelMin) ?? 0;
}

/**
 * Whether the activity fits a break at work at all: at a place near work, or, without a place, unless it needs a bike
 * or a trip out of town (a product choice, not a training rule).
 */
export function fitsWorkBreak(activity: ActivityType, place: Place | undefined): boolean {
  if (place) return place.fromWorkMin !== undefined;
  return activity.category !== 'cycling' && activity.category !== 'swimming' && activity.id !== 'hiking';
}
