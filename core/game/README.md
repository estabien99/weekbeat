# Game module (core/game)

Optional; reacts to logged sessions, never decides (concept doc → "Gamification", issue #7). Pure TypeScript,
derived from logs on every call, nothing stored or edited. Entry point: `gameState(input)`, `null` when the game is
off (`profile.game.enabled` false or household `gameMode` `'off'`). `weekHistory(input)` gives the weeks, their goals and
the weeks in a row to everyone, for the plain mode without points.

| Part         | Rule                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sessions     | `mergedSessions` (core/model/merge.ts): a check-in plus a workout counts once (combo)                                                             |
| Weekly goal  | The person's own goals per ISO week (sessions or minutes, optional categories)                                                                    |
| Changed goal | Each week keeps the goal it had (`goalHistory`); in the week of the change the old or the new one may count                                       |
| Maximum      | `game.weeklyMaxSessions` if set, else the sessions goal, else the minutes goal; beyond it: no credit                                              |
| Week streak  | Weeks in a row with every goal met, or at least half of it done (`partlyFrom`); the running week and paused weeks are skipped                     |
| Missed week  | Restarts the streak quietly; `bestStreak` is kept for good; no message about it                                                                   |
| Pause        | `profile.pauses` + the current `pausedUntil` + an open health hold: paused days count nothing and earn nothing                                    |
| Planned rest | `profile.restDays`: a passed rest day without training (and not paused) earns `restDayXp` once a week; never counts toward the goal or the streak |
| XP           | Minutes × factor of the WHO intensity band (knowledge/), + bonuses: combo, together, variety, complement                                          |
| Levels       | From total XP, start at 1, never go down                                                                                                          |

Numbers (`tuning.ts`) are **game tuning, not fitness rules**: chosen by the user on 23.11.2026, free to change,
no health claim. Intensity bands and complements come from `knowledge/` rules.

Profiles have no age, so the strength quest is offered only while every adult weekly-targets rule (18–64, 65+)
agrees on the number of strength days. Seasonal quests (`SEASONAL_QUESTS`) are game ideas, not fitness rules.
Pause mode, the health hold and planned rest are written by `core/model/health.ts` (issue #4). Every pause is also
kept in `profile.pauses`, so past pause weeks stay frozen after the pause ends; a health hold is recorded there when
the person confirms a doctor's OK.
Competitive mode comes later.

## Your track (#138)

`weekTrack` turns a week into notes for a round loop: every kind of activity is an instrument, done sessions play in
full, planned ones softly. It is derived like everything else here and gives no points. What did not happen is not
drawn, and the tempo follows the kind of activity, never the amount. The app draws the ring (`app/pages/Track.tsx`)
and makes the sound (`app/trackSound.ts`).

## Journeys (#139)

`journeyProgress` derives how far a person is on a journey (`exercises/journeys/`) from their sets and tests. Steps open
one after the other and stay open; a weaker test never closes one. Stored are only the start and the steps a person
says they already know (`journeyRuns`). Exercise snacks a person puts on a
day (`plannedSnacks`) are no sessions: the planner and the session goal never see them.

`journeyMilestones` says what the collected amount opens next. `PAIRS` (`pairs.ts`) are two things that open an extra
together: steps of a skill and weeks with an activity bring a badge and a bell in the track. Gaps cost nothing, what is
open stays open, and which things go together is a game idea without a training claim.
