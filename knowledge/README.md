# Knowledge base

The fitness know-how Weekbeat plans with. It is **data, not code**: the planner reads only these files.
Licensed under [CC BY 4.0](LICENSE) (the code is Apache-2.0), so others can reuse the rules with attribution.

## Files

- `activities.json` — activity catalogue: MET value and verbatim Compendium entry, Health Connect / HealthKit / FIT
  mapping, sources, confidence, `lastReviewed`. `suggest` says how freely the planner may propose it (`liked`: only to
  people who like it, `never`: the person enters it); that is a product choice, not a sourced value. Intensity is derived from MET with the WHO thresholds.
- `rules.json` — rules (`intensity`, `weekly-targets`, `impact`, `complement`, `deload`, `recovery`, `screening`, `dose`, `start`, `start-sets`, `stretch`, `weather`, `principle`), each with the
  verbatim `quote` it encodes. `complement` rules say which need an activity leaves open (e.g. bone loading after
  cycling) and which activities cover it; the planner may suggest, never require them.
- `SOURCES.md` — how each source was used and checked, plus open points.

## Rules for every entry

- a primary source URL (guideline, position stand, review, compendium, platform documentation), not a blog summary
- the verbatim quote or table row it encodes
- `confidence` (`low` | `medium` | `high`) and `lastReviewed` (`YYYY-MM-DD`, the date it was checked against the source)
- German and English text

`knowledge/rules.test.ts` enforces this in CI.

## Status (v1)

| Part                              | Status                                                         | Source                                                     |
| --------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| intensity                         | done                                                           | WHO 2020                                                   |
| weekly-targets                    | done (5–17, 18–64, 65+)                                        | WHO 2020                                                   |
| start for beginners               | first week and small steps                                     | PAG 2018 (US guideline)                                    |
| start with strength training      | one set per exercise is enough                                 | PAG 2018 (US guideline)                                    |
| activity catalogue                | 99 activities                                                  | Compendium 2024 (adults, wheelchair users) + platform docs |
| impact                            | cycling, swimming, jog                                         | systematic review (bone)                                   |
| complement (hobby → needs)        | bone, MTB overuse                                              | systematic reviews, narrative review                       |
| load-recovery                     | deload, no-cap principle; gaps open                            | Delphi consensus, systematic review; ACSM open             |
| strength (frequency, equipment)   | ≥2 sessions/week, body weight counts                           | ACSM 2026 position stand                                   |
| safety (self-check, red flags)    | done (#4), own wording                                         | ACSM screening (NHANES paper)                              |
| stretching (flexibility, warm-up) | holds, sets, daily; no injury claim                            | Delphi consensus 2025                                      |
| yoga                              | counts as strengthening; fitness in older adults; weekly start | NHS; meta-analysis; one study (low)                        |
| skill progression (push-ups)      | own test and retest; progressing optional                      | ACSM 2026; one small trial (low)                           |
| sitting and micro sessions        | sit less, no threshold, break up sitting                       | WHO 2020; NHS                                              |
| exercise and stair snacks         | fitness effect; stair-snack schedule                           | meta-analysis; one RCT (low)                               |
| weather (outdoor sessions)        | thunderstorms only; rain, cold and heat open                   | CDC lightning safety                                       |

## Changing rules

Changes come as pull requests with the source for each change; a maintainer reviews and merges.
A monthly research task proposes updates the same way. Nothing changes unreviewed.
