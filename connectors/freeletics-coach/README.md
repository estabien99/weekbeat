# Freeletics Coach (`freeletics-coach/`)

Freeletics has no public API. Weekbeat does not scrape the app and does not use private or unofficial APIs
(CLAUDE.md → Providers). Instead it **steers** the Coach: the person enters their Coach plan, the planner places
the Coach days in the week, and the week view says what to set in the Coach. Nothing is sent to Freeletics.

## What 0.1 does (`coach.ts`)

- **Coach plan per person** (interview step "Freeletics Coach", redoable in Settings): days per week, session
  length, bodyweight / with weights / both (taking turns), where the weights are (the person's own places), and
  the days the Coach is set to now (optional). Stored as a `Programme` with `connectorId: 'freeletics-coach'`.
- **Activities:** bodyweight sessions count as `bodyweight-vigorous`, sessions with weights as `weight-training`
  (`COACH_ACTIVITY`). Imports later map to the same catalogue types through `ActivityType.mapping`.
- **Planner:** Coach sessions are programme options; sessions with weights go only to the chosen places
  (`ProgrammeSession.placeIds`), and the days the Coach is set to now are preferred (`programme` scoring term).
- **Checklist** (`coachChecklist`): the week's training days, whether they differ from the Coach's current days,
  and the place (Workout Space) per session. The person changes the Coach by hand.
- **Freeletics or a built-in workout** (`meansOf`, #155): until a bodyweight session is done, the person chooses on its
  page. A Coach day done with a built-in workout keeps its Coach slot (`programmeId`), so the planner adds no other one,
  and it leaves the checklist. A session no programme planned remembers the choice as `coachId`. The page says what to do
  and shows no Freeletics content.
- **Done:** "Erledigt" logs the session (`manual`, or a check-in at a place), so the game can count it later.

## Import paths (planned)

| Path                     | Version | How                                                                                                     | Open                                                                                                       |
| ------------------------ | ------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Health Connect (Android) | 0.4     | Read the exercise sessions the Freeletics app writes, merge them with the planned Coach session by time | Check on the device whether Freeletics writes workouts there, and with which exercise type and data origin |
| Apple Health (iPhone)    | 0.4     | Same with HealthKit workouts                                                                            | Not needed in the household now (Android)                                                                  |
| Garmin via intervals.icu | 0.2     | Activities recorded on the watch during a Coach workout                                                 | Only if the person records them                                                                            |
| Data export file         | –       | –                                                                                                       | No download is offered in the app (checked by the user, 23.11.2026)                                        |
| Screenshot reading       | later   | On-device text recognition of the Coach week                                                            | Needs a new dependency: ask first                                                                          |

After a Coach day Heute asks one question (#198): done, and how long? It starts from the usual length (the middle of
the last five). A strength or interval recording that covers most of the planned time, and fits no other session as well, answers it without asking; one at another time
of that day, or for a session at a place, is offered as the answer.

Logs from several sources (check-in + Freeletics + Garmin) are merged into one session before they count
(`core/model/merge.ts`): logs of the same person that overlap in time, not at two different places, become one
session that counts once, through the visit if there is one. A session with a visit and a Coach workout (a planned
programme session, or a workout recorded by a device or app) is a **combo** (`mergedSessions`), derived for the
game, never stored. Imports in 0.2 and 0.4 save their logs with `addLog`, so they merge the same way.

## Provider facts

Read 01.12.2026 from Freeletics' own pages (help centre via its public article API, and the product pages of
freeletics.com). Each fact keeps a verbatim quote; review again by 01.06.2027. Earlier (22.11.2026) the help centre
refused automated reads, so none of this was verified before.

| Fact                                                                      | Quote                                                                                                                                                                                                                            | Source                                                                                                                        | Confidence                                                                                  |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The Coach trains 2–5 days a week; the app accepts only that range         | "In your Coach settings you can choose to train from 2 to 5 times each week."                                                                                                                                                    | [Adjust your Bodyweight Journey preferences](https://help.freeletics.com/hc/en-us/articles/115005747425) (updated 29.11.2026) | high                                                                                        |
| A missed Coach day moves on by itself                                     | "If you are unable to complete your Coach session on the scheduled day it will automatically move to the next calendar day."                                                                                                     | same article                                                                                                                  | high                                                                                        |
| A Space is one Coach setting per location and its equipment               | "Create multiple Coach settings based on all the locations and equipment you have." / "This becomes your main workout space. You can add more locations later."                                                                  | [freeletics.com/en/training](https://www.freeletics.com/en/training/) (product and onboarding texts)                          | medium (marketing and onboarding texts, not a help article)                                 |
| How many Spaces depends on the plan                                       | Coach Pro: "Two workout spaces" – "Set up two Coach environments tailored to your space and equipment"; Coach 360: "Freedom to train anywhere with Spaces"                                                                       | same page                                                                                                                     | medium                                                                                      |
| A Space knows its location type, room and whether gym equipment is shared | "Where is your main workout location?" (Home, Gym, Park, Other); "How big is your home workout space?"; "Is this a private gym or do you share equipment?" – "In busy gyms, your Coach will minimize mid-set equipment changes." | same page                                                                                                                     | medium                                                                                      |
| Equipment is set in the Coach settings                                    | "Tap the gear icon in the top right corner of the Coach screen. Select "Equipment""                                                                                                                                              | [My equipment is not used by the coach](https://help.freeletics.com/hc/en-us/articles/25489638848274)                         | high                                                                                        |
| Apple Health: Freeletics writes its workouts there                        | "It is possible to synchronise all the workouts you are doing in the Training App with Apple Health."                                                                                                                            | [Use the Apple Health feature](https://help.freeletics.com/hc/en-us/articles/115004675105)                                    | high                                                                                        |
| Health Connect: a sync toggle exists; the direction is not stated         | "Enable the "Sync with Health Connect" toggle to activate it. Authorize all the activities in the Health Connect app." (de: "Um dein Freeletics Training direkt mit Health Connect zu synchronisieren")                          | [Connect Freeletics with Health Connect](https://help.freeletics.com/hc/en-us/articles/360016992140) (updated 24.11.2026)     | low that Freeletics writes Coach workouts to Health Connect; check on the device before 0.4 |
| Freeletics also reads other apps' workouts from the health apps           | "automatically import activity and workout data from other apps you have connected to your devices Health App (Apple Health for iOS and Health Connect for Android)"                                                             | [Sync workout data from other apps](https://help.freeletics.com/hc/en-us/articles/15550274001554)                             | high                                                                                        |

What follows for Weekbeat: the checklist names the place per session, which the person matches to a Space (one
Space per place with weights). With Coach Pro only two Spaces exist, so more than two places with weights cannot all
get their own Space. The app does not ask for the person's Freeletics plan and names no plan limits in the UI.
