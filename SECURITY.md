# Security policy

Weekbeat handles health and activity data, so we take security reports seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository
(<https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability>).

Include what you found, how to reproduce it, and the version or commit. We aim to answer within 7 days.

## Supported versions

Weekbeat is pre-1.0 (v0.x). Only the latest release and `main` receive fixes.

## Scope and design

- User data stays on the device (IndexedDB) in v0.x unless the person connects a service or passes something on
  themselves (an export, a calendar file, an invitation). There is no Weekbeat server holding user data.
- Every connection is off by default and goes straight from the device to the service. What is sent:
  - Google Calendar: name, start, length, place and reminder of planned sessions and short breaks.
  - Home Assistant (the person's own): name, start and place of the planned sessions of the next 14 days.
  - intervals.icu: the access key and a date range, to fetch activities; no plans.
  - Open-Meteo: the town name typed in the search and the app language, then the place's coordinates rounded to about
    10 km; no names, plans or health data.
- Connector keys and tokens are stored only on the user's device and never exported in plain text.
- Any optional proxy (e.g. a Cloudflare Worker for CORS) must store nothing.
- Export files contain only an explicit list of tables (`EXPORT_TABLES` in `core/model/db.ts`); imports are checked
  row by row against strict schemas (`core/model/validate.ts`) and only `https:` links are accepted.
- The built app ships a Content-Security-Policy (`vite.config.ts`): scripts and styles only from the app's
  own origin, connections only to that origin and to a fixed list of the hosts that connectors declare.
- `relay.html` has its own policy, because nobody's own Home Assistant can be on that list: it may connect to any host,
  but loads nothing except its own script. It is an unseen page that stores no data, takes messages only from the app
  on the same origin and sends only to addresses in the form of a Weekbeat webhook (`app/haRelay.ts`).

Reports about these guarantees being broken are especially welcome.
