import type { Id, Lang } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { localeOf } from './format.ts';

/** Categories whose activities cover ground, except for the few below. */
const COVERS_GROUND = new Set(['cycling', 'endurance', 'swimming', 'snow', 'water']);
/** Stairs go up; the others stay in the pool, on the ice or under water. */
const STAYS_PUT = new Set(['stair-climbing', 'aqua-fitness', 'ice-hockey', 'curling', 'scuba-diving']);

/** Whether the forms ask for kilometres (always optional). */
export function hasDistance(activityTypeId: Id): boolean {
  const a = activityCatalogue.find((x) => x.id === activityTypeId);
  return !!a && COVERS_GROUND.has(a.category) && !STAYS_PUT.has(a.id);
}

/** "12,5" / "12.5": as the person would type it, without thousands separators. */
export function kmText(km: number, lang: Lang): string {
  return new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: 2, useGrouping: false }).format(km);
}
