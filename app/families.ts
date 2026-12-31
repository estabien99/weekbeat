import type { ActivityType, I18nText, Id } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** One kind of sport that the catalogue knows under several names: it is one record, the others are variations. */
export interface Family {
  name: I18nText;
  /** The first one stands for all of them. */
  ids: readonly [Id, ...Id[]];
}

/**
 * The catalogue tells variations apart, since effort and what a watch records depend on them. For the person they are
 * the same thing: Freeletics is one way to do a bodyweight workout, AMRAP one kind of intervals. So the week has one row
 * for them and the crate one record; logs, plans and numbers keep the exact variation. Which belong together is our own
 * pick, no training rule.
 */
export const FAMILIES: readonly Family[] = [
  {
    name: { de: 'Körpergewichtstraining', en: 'Bodyweight workout' },
    ids: ['bodyweight-moderate', 'bodyweight-vigorous', 'bodyweight-circuit'],
  },
  {
    name: { de: 'Training mit Gewichten', en: 'Weight training' },
    ids: ['weight-training', 'weight-training-vigorous'],
  },
  {
    name: { de: 'Intervall-Workout', en: 'Interval workout' },
    ids: ['hiit', 'hiit-moderate', 'amrap', 'emom', 'tabata'],
  },
  { name: { de: 'Radfahren', en: 'Cycling' }, ids: ['cycling', 'cycling-easy'] },
  { name: { de: 'Indoor-Cycling', en: 'Indoor cycling' }, ids: ['indoor-cycling-class', 'stationary-bike'] },
  { name: { de: 'Wandern', en: 'Hiking' }, ids: ['hiking', 'day-hike'] },
  { name: { de: 'Yoga', en: 'Yoga' }, ids: ['yoga', 'power-yoga'] },
  { name: { de: 'Boxen', en: 'Boxing' }, ids: ['boxing', 'boxing-bag'] },
  { name: { de: 'Aerobic', en: 'Aerobics' }, ids: ['dance-fitness', 'step-aerobics'] },
  { name: { de: 'Tanzen', en: 'Dancing' }, ids: ['dancing', 'ballroom-dancing'] },
  { name: { de: 'Rollschuhe und Inliner', en: 'Skating' }, ids: ['inline-skating', 'roller-skating'] },
];

const BY_ID = new Map(FAMILIES.flatMap((f) => f.ids.map((id) => [id, f] as const)));

/** The activity that stands for all variations; itself where there are none. */
export const leadOf = (id: Id): Id => BY_ID.get(id)?.ids[0] ?? id;
export const sameFamily = (a: Id, b: Id): boolean => leadOf(a) === leadOf(b);

/** What the record of an activity is called. */
export const recordName = (activity: Pick<ActivityType, 'id' | 'name'>): I18nText =>
  BY_ID.get(activity.id)?.name ?? activity.name;

/** Every way to do it, the one that stands for all first. */
export const variationsOf = (id: Id): ActivityType[] =>
  (BY_ID.get(id)?.ids ?? [id]).flatMap((x) => activityCatalogue.find((a) => a.id === x) ?? []);

/** One for each kind of sport, in the same order: the first of each that is in the list. */
export const oneOfEach = <A extends Pick<ActivityType, 'id'>>(activities: readonly A[]): A[] =>
  activities.filter((a, i) => activities.findIndex((b) => sameFamily(a.id, b.id)) === i);
