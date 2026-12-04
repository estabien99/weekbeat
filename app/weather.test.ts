import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import forecast from '../connectors/open-meteo/fixtures/forecast.json' with { type: 'json' };
import { db } from './db.ts';
import { FRESH_MS, disableWeather, enableWeather, refreshWeather, storedWeather } from './weather.ts';

const munich = { name: 'München, Bayern, Deutschland', latitude: 48.1, longitude: 11.6 };
const now = new Date('2026-12-04T12:00:00Z');
const ok = () => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(forecast)));

beforeEach(async () => {
  await db.connectors.clear();
  await db.weather.clear();
});

describe('weather in the app', () => {
  it('is off and asks nothing until a town is chosen', async () => {
    const f = ok();
    expect(await refreshWeather('2026-12-07', '2026-12-13', '2026-12-04', now, f)).toBe('off');
    expect(f).not.toHaveBeenCalled();
  });

  it('stores the forecast for the week and asks again only when it is stale', async () => {
    await enableWeather(munich, now);
    const f = ok();
    expect(await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', now, f)).toBe('updated');
    expect((await storedWeather('2026-11-30', '2026-12-06')).map((d) => d.date)).toEqual([
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', now, f)).toBe('fresh');
    const later = new Date(now.getTime() + FRESH_MS + 1);
    expect(await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', later, f)).toBe('updated');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('keeps what it has when Open-Meteo cannot be reached', async () => {
    await enableWeather(munich, now);
    await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', now, ok());
    const down = vi.fn<typeof fetch>(async () => new Response('{}', { status: 429 }));
    const later = new Date(now.getTime() + FRESH_MS + 1);
    expect(await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', later, down)).toBe('error');
    expect(await storedWeather('2026-11-30', '2026-12-06')).toHaveLength(3);
  });

  it('drops the forecast when the town changes or weather is turned off', async () => {
    await enableWeather(munich, now);
    await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', now, ok());
    await enableWeather({ name: 'Berlin, Deutschland', latitude: 52.5, longitude: 13.4 }, now);
    expect(await db.weather.count()).toBe(0);
    await refreshWeather('2026-11-30', '2026-12-06', '2026-12-04', now, ok());
    await disableWeather();
    expect(await db.weather.count()).toBe(0);
    expect(await db.connectors.count()).toBe(0);
  });

  it('asks nothing for a week that is over', async () => {
    await enableWeather(munich, now);
    const f = ok();
    expect(await refreshWeather('2026-11-23', '2026-11-29', '2026-12-04', now, f)).toBe('fresh');
    expect(f).not.toHaveBeenCalled();
  });
});
