import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { weatherConflicts, type IsoDate, type PlannedSession } from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { db } from './db.ts';
import { refreshWeather, storedWeather } from './weather.ts';

/** Keeps the forecast of the days fresh while a page is open; without a town nothing is asked (#230). */
export function useFreshWeather(from: IsoDate, to: IsoDate, today: IsoDate): void {
  useEffect(() => {
    void refreshWeather(from, to, today, new Date());
  }, [from, to, today]);
}

/** The sessions planned outdoors on a day with a thunderstorm forecast. */
export function useStorms(sessions: readonly PlannedSession[], from: IsoDate, to: IsoDate): ReadonlySet<string> {
  const data = useLiveQuery(
    async () => ({ weather: await storedWeather(from, to), places: await db.places.toArray() }),
    [from, to],
  );
  if (!data) return new Set();
  const found = weatherConflicts({
    anchors: sessions,
    places: data.places,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    weather: data.weather,
  });
  return new Set(found.map((c) => c.sessionId));
}
