import { describe, expect, it, vi } from 'vitest';
import forecast from './fixtures/forecast.json' with { type: 'json' };
import geocoding from './fixtures/geocoding-muenchen.json' with { type: 'json' };
import rateLimited from './fixtures/rate-limited.json' with { type: 'json' };
import {
  ATTRIBUTION,
  FORECAST_HOST,
  GEOCODING_HOST,
  coarse,
  conditionOf,
  daysNeeded,
  fetchForecast,
  forecastUrl,
  openMeteo,
  parseForecast,
  parseSearch,
  searchPlaces,
  searchUrl,
} from './openMeteo.ts';

const reply = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe('Open-Meteo connector', () => {
  it('declares both hosts, no health data and no settings to type', () => {
    expect(openMeteo.permissions.map((p) => p.host)).toEqual([GEOCODING_HOST, FORECAST_HOST]);
    expect(openMeteo.permissions.every((p) => !p.healthData && p.sends.de && p.sends.en)).toBe(true);
    expect(openMeteo.capabilities).toEqual(['read-weather']);
    expect(openMeteo.settings).toEqual([]);
    expect(ATTRIBUTION.href).toBe('https://open-meteo.com/');
  });

  it('rounds coordinates to 0.1° before they leave the device', () => {
    expect(coarse(48.13743)).toBe(48.1);
    expect(coarse(11.57549)).toBe(11.6);
    expect(coarse(-0.04)).toBe(-0);
    const url = new URL(forecastUrl({ latitude: 48.13743, longitude: 11.57549 }, 7));
    expect(url.host).toBe(FORECAST_HOST);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '48.1',
      longitude: '11.6',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: '7',
    });
  });

  it('asks for 1 to 16 days only', () => {
    const days = (n: number) =>
      new URL(forecastUrl({ latitude: 1, longitude: 1 }, n)).searchParams.get('forecast_days');
    expect(days(0)).toBe('1');
    expect(days(30)).toBe('16');
  });

  it('maps WMO codes as Open-Meteo lists them', () => {
    expect([0, 1].map(conditionOf)).toEqual(['clear', 'clear']);
    expect([2, 3, 45, 48].map(conditionOf)).toEqual(['cloudy', 'cloudy', 'fog', 'fog']);
    expect([51, 57, 61, 67, 80, 82].map(conditionOf)).toEqual([
      'drizzle',
      'drizzle',
      'rain',
      'rain',
      'showers',
      'showers',
    ]);
    expect([71, 77, 85, 86].map(conditionOf)).toEqual(['snow', 'snow', 'snow', 'snow']);
    expect([95, 96, 97, 99].map(conditionOf)).toEqual(['thunderstorm', 'thunderstorm', 'thunderstorm', 'thunderstorm']);
    expect(conditionOf(4)).toBeUndefined();
  });

  it('parses a recorded forecast', () => {
    const { days, skipped } = parseForecast(forecast);
    expect(skipped).toBe(0);
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({
      date: '2026-12-04',
      condition: 'snow',
      tempMaxC: -1.3,
      tempMinC: -3.4,
      precipitationMm: 0,
      precipitationProbability: expect.any(Number),
    });
    expect(days.map((d) => d.condition)).toEqual(['snow', 'snow', 'fog', 'cloudy', 'fog', 'snow', 'snow']);
  });

  it('leaves out days without a known code and values that are null', () => {
    const { days, skipped } = parseForecast({
      daily: { time: ['2026-12-07', '2026-12-08', 'x'], weather_code: [95, null, 0], temperature_2m_max: [null, 1, 2] },
    });
    expect(days).toEqual([{ date: '2026-12-07', condition: 'thunderstorm' }]);
    expect(skipped).toBe(2);
    expect(() => parseForecast(rateLimited)).toThrow(/no daily forecast/);
  });

  it('parses a recorded town search into rounded places', () => {
    expect(parseSearch(geocoding)).toEqual([
      { name: 'München, Bayern, Deutschland', latitude: 48.1, longitude: 11.6 },
      { name: 'München, Brandenburg, Deutschland', latitude: 51.6, longitude: 13.3 },
    ]);
    expect(parseSearch({})).toEqual([]);
    expect(
      parseSearch({
        results: [{ name: 'Berlin', admin1: 'Berlin', country: 'Deutschland', latitude: 52.52, longitude: 13.41 }],
      }),
    ).toEqual([{ name: 'Berlin, Deutschland', latitude: 52.5, longitude: 13.4 }]);
  });

  it('sends only the typed name and the language when searching', async () => {
    const url = new URL(searchUrl(' München ', 'de'));
    expect(url.host).toBe(GEOCODING_HOST);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      name: 'München',
      count: '5',
      language: 'de',
      format: 'json',
    });
    const f = reply(geocoding);
    expect(await searchPlaces('München', 'de', f)).toHaveLength(2);
    expect(f.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    const none = reply(geocoding);
    expect(await searchPlaces('M', 'de', none)).toEqual([]);
    expect(none).not.toHaveBeenCalled();
  });

  it('fetches the days of the planning week only', async () => {
    const f = reply(forecast);
    const settings = { latitude: 48.13743, longitude: 11.57549, today: '2026-12-04' };
    const res = await fetchForecast({ settings, from: '2026-12-07', to: '2026-12-13' }, f);
    expect(res.weather?.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    const sent = new URL(f.mock.calls[0]![0] as string);
    expect(sent.searchParams.get('latitude')).toBe('48.1');
    expect(sent.searchParams.get('forecast_days')).toBe('10');
  });

  it('asks nothing for a week that is over, and fails clearly without a location or on errors', async () => {
    const f = reply(forecast);
    const settings = { latitude: 48.1, longitude: 11.6, today: '2026-12-04' };
    expect(await fetchForecast({ settings, from: '2026-11-23', to: '2026-11-29' }, f)).toEqual({ weather: [] });
    expect(f).not.toHaveBeenCalled();
    await expect(fetchForecast({ settings: {}, from: '2026-12-07', to: '2026-12-13' }, f)).rejects.toThrow(/location/);
    await expect(
      fetchForecast({ settings, from: '2026-12-07', to: '2026-12-13' }, reply(rateLimited, 429)),
    ).rejects.toThrow(/429/);
  });

  it('counts forecast days from today', () => {
    expect(daysNeeded('2026-12-04', '2026-12-04')).toBe(1);
    expect(daysNeeded('2026-12-04', '2026-12-13')).toBe(10);
    expect(daysNeeded('2026-12-04', '2026-12-03')).toBe(0);
  });
});
