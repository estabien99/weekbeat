import type { ActivityType, DailyWeather, IsoDate, KnowledgeRule, Place, PlannedSession } from '../model/types.ts';

/**
 * Weather in the planner: only through `weather` rules in the knowledge base (CDC lightning safety: postpone
 * outdoor activity when thunderstorms are forecast). Without a rule or a forecast, weather changes nothing.
 */

/** Whether a session needs the outdoors: at an outdoor place, or nowhere in particular for an outdoor activity. */
export function needsOutdoors(activity: ActivityType, place: Place | undefined): boolean {
  return place ? place.kind === 'outdoor' : activity.setting === 'outdoor';
}

/** Dates whose forecast shows a condition a weather rule keeps outdoor sessions away from. */
export function avoidOutdoorDates(
  rules: readonly KnowledgeRule[],
  weather: readonly DailyWeather[] | undefined,
): Set<IsoDate> {
  const avoid = new Set(rules.flatMap((r) => (r.part === 'weather' ? r.data.avoidOutdoorOn : [])));
  return new Set((weather ?? []).filter((d) => avoid.has(d.condition)).map((d) => d.date));
}

export interface WeatherConflict {
  sessionId: string;
  date: IsoDate;
  condition: DailyWeather['condition'];
}

/**
 * Planned outdoor sessions (proposed or accepted, not yet done) on days a weather rule advises against. The app
 * offers to move or swap them (replan); the planner never changes them itself.
 */
export function weatherConflicts(input: {
  anchors: readonly PlannedSession[];
  places: readonly Place[];
  catalogue: readonly ActivityType[];
  rules: readonly KnowledgeRule[];
  weather?: readonly DailyWeather[];
}): WeatherConflict[] {
  const dates = avoidOutdoorDates(input.rules, input.weather);
  if (dates.size === 0) return [];
  const byDate = new Map((input.weather ?? []).map((d) => [d.date, d.condition]));
  const out: WeatherConflict[] = [];
  for (const s of input.anchors) {
    if (s.status !== 'proposed' && s.status !== 'accepted') continue;
    const date = s.start.slice(0, 10);
    if (!dates.has(date)) continue;
    const activity = input.catalogue.find((a) => a.id === s.activityTypeId);
    const place = input.places.find((p) => p.id === s.placeId);
    if (!activity || !needsOutdoors(activity, place)) continue;
    out.push({ sessionId: s.id, date, condition: byDate.get(date)! });
  }
  return out;
}
