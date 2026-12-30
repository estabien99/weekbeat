# Weekly planner (core/planner)

Deterministic rule engine with scoring (concept doc → "Weekly planner"): same inputs, same plan. Pure TypeScript:
no clock, no storage, no randomness. Entry point: `planWeek(input)`.

| Step             | File             | What it does                                                                                                                                                                       |
| ---------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collect inputs   | `week.ts`        | One person's week in week minutes: windows, busy blocks, anchors, logs, memberships                                                                                                |
|                  | `candidates.ts`  | Options (programme days, hobbies, sourced complements, path step) × places × free stretches                                                                                        |
| Hard constraints | `constraints.ts` | Health hold, pause, planned rest days, setting, equipment, window, overlap (travel included), opening hours, programme days, one session a day, recovery, check-in limits, weather |
| Score candidates | `score.ts`       | Goal fit, programme, path, together, complement, own, variety, balance, membership, spread, distance (0…1 each)                                                                    |
| Pick and explain | `plan.ts`        | Greedy pick up to the goal and the weekly maximum, fixed tie-break order                                                                                                           |
|                  | `why.ts`         | One line per session, de + en, from the two strongest terms                                                                                                                        |
| Offers and notes | `plan.ts`        | Deload offers (never applied) and neutral notes when the week falls short                                                                                                          |
| Household        | `candidates.ts`  | Also tries the start of a household member's same session; `together` term                                                                                                         |
| Replan           | `replan.ts`      | Offers only: new slots (same place, one per day), 20-min home fallback, let go                                                                                                     |

Rules:

- **Rules only from `knowledge/`.** Complements, deload and recovery gaps come from rule data. The recovery check is
  inactive until a sourced `recovery` rule exists (issue #3).
- **Weather** (#118): `PlanInput.weather` is the stored forecast (Open-Meteo connector). It acts only through
  `weather` rules: on a day whose condition a rule names (now: thunderstorms, CDC), new sessions that need the
  outdoors are not planned. `weatherConflicts` lists planned outdoor sessions on such days for the app's note;
  replan then offers other days or the home fallback. Without a rule or a forecast, weather changes nothing.
- **One session a day** (owner decision 25.12.2026, not a training rule): a day with a planned, done or logged session
  gets no proposal and no replan offer; only the person adds a second one. Micro sessions and snacks do not count.
- **Never more than the goal.** The planner plans up to the person's own goals and, if set, their
  `game.weeklyMaxSessions`; there is no other weekly maximum.
- **The person's own activities first** (owner decision 26.12.2026): hobbies, their programme and what they want more
  of go before what Weekbeat adds (complements, workouts), which never outnumbers them: three sessions for a cyclist
  are two rides and one other. An open path step is the person's choice too.
- **Spread** (same decision, not a training rule): sessions keep at least a free day in between where the times allow.
- **Kinds of rides** (#230, `rides.ts`): when a week has several rides, the ones picked in this run get a kind once the
  week is picked. The rides of one activity share the same total between a `long` one (up to 1.3 times the average, never
  beyond the `long-session` rule) and `easy` ones; one longer ride may be `brisk`. Hard sessions stay within the
  `hard-sessions` rule, with a day in between, also to the Sunday before and the Monday after (#284). No brisk one for
  beginners, in a quieter week or without rides in the last four weeks, and with two rides only every other week. A
  length the person set stays. Not in the first week or on the way to a big ride. All numbers but the two rules are
  product choices.
- **Big goal** (#230, `bigGoal.ts`, `core/model/bigGoal.ts`): one long session a week toward a distance on a day the person
  chose. It grows evenly over the weeks left, never by more than the `long-session` rule's step over the longest one of
  its last days, and stops at the goal; a week that fell through just moves the way. With no outing and no entry in those
  days there is no long session: the note `long-unknown` asks for the longest one lately (#258). The last two weeks have less
  (`taper` rule), the day itself becomes a session. The long one picks its day first and shrinks to the free time (note
  `long-short`); it counts toward the weekly goal and is left out in a quieter week. The other sessions of the sport are
  `easy`, with at most one `brisk` a week (none for beginners). That split, their length (three quarters of the long one
  at most) and the second session of the sport from three sessions a week on are product choices, not training rules.
- **Taking turns** (owner decision 28.12.2026, not a training rule): among the person's own activities, `balance` also
  counts the last four weeks (done, or planned and not done), so with more activities than sessions each one comes up.
- **Falling through** (`skips.ts`, #65): what was left over after the week's goal was reached, or lay in a pause, does
  not count. When only the same day is left, one session a week gets half its usual length (at least 15 minutes).
- **A missing place** gets its own note (`no-place`) instead of the one about free times.
- **Session length** comes from the programme, else `profile.preferredSessionMin`. Without that the planner is in
  **auto mode** (issue #64): an activity the person has logged keeps the median of their own logs (a long MTB ride
  stays long); everything else gets the minutes still open this week (own minutes goal, else the WHO adult minimum)
  ÷ the sessions still open, capped at the longest free stretch; once the minutes are reached, target ÷ sessions
  goal. Sessions picked in the same run do not change it (a programme's do). Without a sessions goal or weekly target, hobbies and complements are not planned and a note asks for a
  length.
- **Weights** (`DEFAULT_WEIGHTS`) are engine tuning, not fitness rules: they only rank options that passed every hard
  constraint.
- **Determinism:** every input list is sorted by id first; equal scores fall back to start, origin, place, activity.
- **Built-in workouts** (issue #64, needs `input.exercises`): while the week has fewer strength days than the WHO
  adult rule's `strengthDaysMin`, or a complement rule asks for strength, the planner offers a workout from
  `core/workouts`. Each muscle group wants that many days (one when only a complement asks); the template whose
  groups miss the most days per group wins (then in total, then template order; abs and obliques count as one here). Done sessions count their workout's
  exercises, else the activity's sourced `muscleGroups`. With `input.gear` (the household's gear) the templates built
  around it join in and win ties per group; they are planned at home only, never in a work break. The session stores its exercises and keeps them when moved.
  Exercises take turns (#230): each place in a workout goes to the suitable exercise the person's planned and done
  workouts used longest ago; length, muscle groups and gear stay. Variants of the same level take turns with their main
  exercise (#105), harder and easier ones do not. A product choice, not a training rule.
- **Paths** (#107): `PlanInput.pathFocus` holds each person's current step of their active path when it asks for
  days of activity (the app derives it, `app/pathFocus.ts`). While the week has fewer matching days, matching
  activities become options and the `path` term prefers them, with "Schritt n von m in „…“" as the why. A soft
  preference: it never adds sessions beyond the person's goal (`path.ts`).
- **Journeys** (#177): `PlanInput.journeyFocus` holds the open step of each person's journey (the app derives it,
  `app/journeyData.ts`). A built-in workout starts with it where it fits the template, and `Plan.snacks` suggests days
  for one short set until the week has as many as the WHO's strength days: never on rest days or in a pause, always
  with a day in between. Sets and coming days of an Übungsblock on the step count like snacks. Snacks are no sessions: they need no free window and never count toward the goal
  (`journey.ts`).
- **Programmes** (e.g. the Freeletics Coach): sessions take turns in `typicalSessions` order, one per day; a session
  with `placeIds` only goes to those places (and gets no home fallback); the programme's current `weekdays` score
  full, other days half, so the plan keeps them unless another day fits clearly better.
- **An own plan** (`ownPlan.ts`, #230; a programme with `connectorId` `own`): its named days come in the order the person
  wrote them, and a new week goes on after the last day planned or done, so a missed day comes up again. Inside a week
  a later day of the plan never lands before an earlier one, and the first ones leave room for the rest. Its days get
  their place before the other suggestions, after the goals about certain activities, and never beyond the goal. A
  session keeps the day's name, note and exercises as they were when it was planned (`planDay`, `workout`).
- **Replan never changes the plan.** `replan(input, { sessionId, notBefore })` returns offers; the app applies the
  one the person taps. The fallback length (20 min) is the concept doc's "20-minute home session".
- **Household:** each person keeps their own goals; people are planned in id order, and a later person can join an
  earlier person's anchor or proposal (same activity, place and start). Both sessions list each other in
  `withProfileIds`; the earlier person's why line stays as planned.
