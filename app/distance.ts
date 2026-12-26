import type { Id, Lang } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { localeOf } from './format.ts';

/** Categories whose activities cover ground; stairs do not, they go up. */
const COVERS_GROUND = new Set(['cycling', 'endurance', 'swimming', 'snow', 'water']);

/** Whether the forms ask for kilometres (always optional). */
export function hasDistance(activityTypeId: Id): boolean {
  const a = activityCatalogue.find((x) => x.id === activityTypeId);
  return !!a && COVERS_GROUND.has(a.category) && a.id !== 'stair-climbing';
}

/** "12,5" / "12.5": as the person would type it, without thousands separators. */
export function kmText(km: number, lang: Lang): string {
  return new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: 2, useGrouping: false }).format(km);
}
