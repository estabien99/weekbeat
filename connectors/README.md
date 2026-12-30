# Connectors

One folder per connector (`connectors/<id>/`), each exporting a `Connector` (`connectors/types.ts`).
Every connector is optional; the app works with manual entries alone.

Planned (concept doc → "Connectors"): `wellpass` and `freeletics-coach` (0.1, manual / steered),
`intervals-icu` (Garmin), `ical` (0.2, below), `open-meteo` (0.2, below), `home-assistant` (0.3, below), `google-calendar` (0.3, below),
`health-connect`, `apple-health` (0.4), later `urban-sports-club`, `wellhub`, `strava`.

Rules:

- Declare every host and what is sent in `permissions`; the user sees it before enabling.
- Secrets (API keys, tokens) stay on the user's device; never in the repo, logs or exports.
- Map sport types through `ActivityType.mapping` (Health Connect / HealthKit / FIT), no own vocabulary.
- Provider names only descriptively ("works with Wellpass"), no logos without permission.
- No copied studio or partner data in the repo: each user keeps their own catalogue.

## Memberships (`membership/`)

Wellpass, Urban Sports Club, Wellhub, a single gym or club, or any other membership share one manual module:
`membership/providers.ts` lists the providers (names only, neutral icons, no logos), and the core keeps memberships
and the household's own places (`core/model/memberships.ts`). No provider offers a member API, so there is no
`sync`; check-ins are logged by hand (source `checkin:<provider>`, `sourceRef` = membership id, `placeId`).
Marking a planned session at a place as done logs the visit too; a check-in and a "done" for the same session merge
into one visit (`core/model/merge.ts`).

- Check-in limits: per day and per month on the membership, per month on a venue, as the person enters them.
  Where the monthly limit is left empty, the app applies a limit the provider states (`providers.ts` → `limits`,
  e.g. the Wellpass Plus 1 limit from 1 Jan 2027). The planner never plans past a limit and says so in a neutral
  note.
- Value meter: the month's visits through the person's memberships at their single-visit prices, next to the
  own share. Information only, no target or loss wording.

- Coverage is explicit: a place lists every membership that covers it. A linked add-on (Wellpass Plus 1) starts
  ticked with its main membership and can be unticked per place.
- Prices, plans and check-in limits differ by plan and city and are entered by the person. A provider fact goes
  into `providers.ts` only with a primary source (the provider's own pages), a verbatim quote and a review date;
  the form shows it as a hint with its source. Checked 22.11.2026: Wellpass (help centre, incl. the Plus 1 limit of
  10 check-ins per month from 1 Jan 2027), Urban Sports Club (prices page), Wellhub (partner academy only: the
  member help centre blocks automated reads).

## Freeletics Coach (`freeletics-coach/`)

No API: Weekbeat steers the Coach (Coach plan in the interview, Coach days planned like other programme sessions,
a checklist of days and places to set in the Coach) and never reads it. Import paths (Health Connect in 0.4,
Garmin in 0.2) and the open checks are in `freeletics-coach/README.md`.

## Weather: Open-Meteo (`open-meteo/`, #118)

Daily forecast for one place per household, for the planner and the week view. Off until the person searches a town
in Settings → Weather and picks it (owner decision 04.12.2026: town search, no device location).

- **Sent** (declared in `permissions`): the typed town name and the app language to `geocoding-api.open-meteo.com`
  when the person presses "Suchen"; the chosen place's coordinates rounded to 0.1° (about 10 km) and the daily
  variables to `api.open-meteo.com`. No names, sessions or health data. Both hosts are in the CSP `connect-src`
  (`vite.config.ts`), and e2e checks it lists nothing else.
- **Stored on the device, never exported:** the place (`connectors` table) and the latest forecast per day
  (`weather` table, fetched again after 3 hours at most). Turning weather off or choosing another place deletes the
  forecast.
- **Terms** (read 04.12.2026): free API for non-commercial use (a free, open-source app without ads or
  subscriptions qualifies), under 10,000 calls a day per IP; data under CC BY 4.0 with a "Weather data by
  Open-Meteo.com" link next to every forecast shown; Open-Meteo's logs may hold coordinates for 90 days. Sources and
  quotes are in `open-meteo/openMeteo.ts`.
- **Planner:** only through `weather` rules in `knowledge/` (now: thunderstorms, CDC lightning safety). New outdoor
  sessions avoid thunderstorm days; planned outdoor sessions on such days get a note and the usual "Verschieben"
  offers, never a silent change. Rain, cold and heat are shown, not acted on, until a source or the owner decides.
- **Tests** use recorded responses in `open-meteo/fixtures/` and never call the network.

## Calendar: iCal (`ical/`, #124)

Busy times from any calendar that exports iCalendar (RFC 5545), per person, for the planner's hard constraint
"no overlap with calendar events". Owner decisions 07.12.2026: parse in the app with
[ical.js](https://github.com/kewisch/ical.js) (MPL-2.0, unmodified, loaded only when someone imports a calendar, see
`NOTICE`); ways in are an `.ics` file or pasted text in Settings → Calendar. No Worker or proxy: a link fetch is a
later, separate decision (most calendar feeds send no CORS headers, and it would need a wider CSP `connect-src`).

- **Read:** events in this week and the next twelve, recurring series expanded with their exceptions and moved
  instances; time zones from the file's `VTIMEZONE` blocks, IANA `TZID`s without one, else device time. Free
  (`TRANSP:TRANSPARENT`) and cancelled events don't count; all-day events count only when marked busy
  (`TRANSP:OPAQUE`). Limits: 10 MB of text, 20,000 recurrence steps per series, 5,000 busy blocks.
- **Writing** (`icalWrite.ts`, #197): planned sessions as an .ics file with a reminder each, which the person adds to
  their own calendar. Entries carry `#weekbeat` in the description; the import skips those, so a calendar that comes
  back in never blocks the plan's own times.
- **Kept:** start and end of each busy block in the person's `Availability.busy` (`source: 'ical'`); a new import
  replaces the person's earlier calendar blocks. Titles, places, attendees and descriptions are never stored. The
  import record (`connectors` table, id `ical:<profileId>`) is never exported; the busy blocks are part of the export
  like the person's time windows.
- **Sent:** nothing (`permissions` is empty), so the CSP is unchanged.
- **Secret links:** calendar addresses such as Google's "secret address in iCal format" are not stored at all yet;
  when a link fetch comes, the address stays on the device like an API key and is never exported or logged.

## Garmin activities: intervals.icu (`intervals-icu/`, #128)

Completed activities from intervals.icu, which syncs with Garmin Connect officially. Off until a person agrees to the
health-data processing (GDPR Art. 9) and connects their own intervals.icu account in Settings → Garmin activities.

- **Sign-in** (owner decision 09.12.2026): OAuth as a _public client_ with PKCE (S256), straight from the browser; no
  client secret, no Worker. intervals.icu's API Terms (effective 31.12.2026) require OAuth instead of personal API keys
  for apps used by several people. The public client id comes from the build (`VITE_INTERVALS_CLIENT_ID`, set in
  `.github/workflows/pages.yml` for the published web app); without it the card says the connection is not
  available. Scope `ACTIVITY:READ` only; wellness (sleep, HRV) needs an owner decision first.
- **Sent** (declared in `permissions`): the access token and the date range to `intervals.icu`; back come `id`,
  `start_date_local`, `type`, `moving_time`, `elapsed_time`, `device_name`, `source`, and `distance` only once the person agreed to kilometres (no GPS, heart rate or power).
  `intervals.icu` is in the CSP `connect-src`. Checked 09.12.2026: the API and the token endpoint answer CORS.
- **Stored:** the token per person in `connectors` (`intervals-icu:<profileId>`, never exported); activities as logs
  (`source` `garmin` for Garmin Connect, else `intervals.icu`; `sourceRef` `intervals:<id>` so a second sync adds
  nothing; `device` for the attribution), merged with check-ins and manual logs (`core/model/merge.ts`).
- **Types:** intervals.icu type → FIT sport/sub-sport (`INTERVALS_TO_FIT`, names checked against the FIT SDK) → the
  first catalogue type with the same sub-sport, else the sport's generic type. Unknown types are reported, not guessed.
  FIT can't tell weights from bodyweight training (both `training/strengthTraining`): what the person likes wins, else
  it is weight training. A type Weekbeat does not know ("Workout") is kept on the device and the person says what it
  was, or leaves it out.
- **Not available through the API:** Strava-sourced activities (stubs, counted and reported). intervals.icu wrote on
  09.10.2026 that it may have to block Garmin data in its API (Garmin's new terms); such activities would arrive as
  placeholders and are reported the same way.
- **Attribution:** "Garmin [device model]" under every session with Garmin data (Garmin API Brand Guidelines); no logo.
- **Disconnect** withdraws the access at intervals.icu (`DELETE /api/v1/disconnect-app`) and deletes the token; synced
  activities stay until the person deletes them.

## Google Calendar (`google-calendar/`, #317)

Planned sessions and short breaks in the person's own Google Calendar, following every change in Weekbeat. Off until a
person agrees and connects their Google account in Settings. One way: the plan is the source, a change made at Google
changes nothing here.

- **Sign-in** (owner decision 30.12.2026: no server): straight from the browser with an access token in the return
  address (Google's flow for client-side web apps). Google's token endpoint wants a client secret from web apps even
  with PKCE, so there is no refresh token: the token works for about an hour, then changes wait and the app offers one
  tap. No Google script is loaded. The public client id comes from the build (`VITE_GOOGLE_CLIENT_ID`); without it
  nothing of this shows. The Android app is built without it, because Google refuses to sign people in inside an app's
  web view; the calendar file stays there.
- **Scope** `calendar.app.created` only: Weekbeat makes a calendar called "Weekbeat" and can't see or change others.
- **Sent** (declared in `permissions`): name, start, length, place and reminder to `www.googleapis.com`; the token to
  `oauth2.googleapis.com` when disconnecting. No reasons, friends' names, logs, health or body data. Both hosts are in
  the CSP `connect-src`. Checked 30.12.2026: both answer CORS.
- **What changes:** the app compares the plan with what it last sent (`ConnectorState.sent`) and sends the difference.
  Days the plan rests are taken out and come back afterwards. What lies in the past stays, except a session that was
  moved or let go before it was due. Event ids derive from session ids, so nothing doubles.
- **Kept:** token, its end, calendar id, reminder and what was sent, per person in `connectors`
  (`google-calendar:<profileId>`), never exported. After a restore the person connects again and gets a new calendar.
- **The calendar is gone** (deleted at Google, or another account): nothing is made unasked; the app says so.
- **Disconnect** withdraws the access and forgets everything here. The calendar stays unless the person has it deleted.
- **Import:** events carry `#weekbeat`, which the iCal import skips, so they never block the plan's own times.

## Reminders: Home Assistant (`home-assistant/`, #318)

The next sessions in a to-do list at home and one message on the phone before each, for people who use Home Assistant.
Weekbeat can't remind while it is closed, so an automation in the person's own Home Assistant does; they import it from
`/home-assistant/` (one blueprint per language). Off until the person says that a test message arrived.

- **Way in** (owner decision 30.12.2026): a webhook with 128 random bits in its name, not an access token. A long-lived
  token opens the whole home; the webhook only changes these reminders. Checked with Home Assistant 2026.2.3: webhooks
  answer every website (CORS), the REST API only origins the person adds to `cors_allowed_origins`.
- **Sent** (declared in `permissions`): title, start and place of the accepted sessions of the next 14 days, as the
  whole list each time; after a change, when the app opens (at most every 12 hours without a change) and on "Jetzt
  senden". Nothing at all during a health hold; in a pause only booked classes and dates with friends.
- **No receipt:** Home Assistant answers 200 for unknown or refused webhooks too. That is why there is a test message.
- **Addresses:** https everywhere; http only for hosts of the home network, where Chromium asks for access to the local
  network. Firefox, Safari and the Android app need https.
- **CSP:** the app's `connect-src` stays a fixed list. `relay.html` (`app/haRelay.ts`), an unseen page of its own without
  data, has a wide `connect-src` and takes only Weekbeat webhook addresses.
- **Stored:** address, webhook name and the last list sent, per person in `connectors` (`home-assistant:<profileId>`),
  never exported. Disconnecting, deleting everything or replacing the people by an import empties the list in Home
  Assistant when it can be reached.
- **Blueprint:** looks every five minutes for sessions that start in "minutes before"; touches only list entries that
  carry its own mark. To try a change, import it into a test installation (`pip install homeassistant`) and post to
  the webhook.
