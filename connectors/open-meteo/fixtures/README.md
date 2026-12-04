# Recorded Open-Meteo responses

Unit tests use these files; they never call the network.

- `forecast.json`: `GET https://api.open-meteo.com/v1/forecast?latitude=48.1&longitude=11.6&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max&timezone=Europe/Berlin&forecast_days=7`,
  recorded 04.12.2026, unchanged. (The connector asks with `timezone=auto` and without wind gusts; the shape is the same.)
- `geocoding-muenchen.json`: `GET https://geocoding-api.open-meteo.com/v1/search?name=München&count=5&language=de&format=json`,
  recorded 04.12.2026 and trimmed to the first two of five results; the second keeps only some fields (the API leaves
  out empty fields, so the shape is valid).
- `rate-limited.json`: the HTTP 429 body the forecast API sent on 04.12.2026 once the dev environment's shared IP
  had used up the daily free limit.

Licence of the recorded data: weather data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0
([licence](https://open-meteo.com/en/licence)); place names from GeoNames (CC BY 4.0) through Open-Meteo's
geocoding API. The forecast in `e2e/screens.spec.ts` is made up for the test.
