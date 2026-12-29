# Exercise library

What an exercise is and how to do it, in German and English. The planner and workouts pick exercises from here.
Licensed under [CC BY-SA 4.0](LICENSE): the code is Apache-2.0 and `knowledge/` is CC BY 4.0. This folder is
share-alike because its texts are adaptations of [wger](https://wger.de/) entries.

## Files

- `exercises.json`: the curated entries, each an `Exercise` (`core/model/types.ts`).
- `journeys/`: one JSON file per journey (#139), see below.
- `SOURCES.md`: where the entries come from and how they were checked.
- `exercises.test.ts`: enforces attribution, licence, both languages, the shared vocabularies, variant links, and
  no health claims or doses.

## Rules for every entry

- **Curated, not bulk-imported.** Each entry is read and picked by hand. It is only included if the source text
  has real steps and a licence we can share under CC BY-SA 4.0: CC BY-SA 4.0, CC BY-SA 3.0, CC BY 4.0 or CC0.
  Exception: where the source clearly describes a variant but has no steps, we write the steps ourselves from its
  description and say so in `SOURCES.md` (e.g. `incline-push-up`).
- **Attribution in `source`:** wger uuid and id, link, licence, authors, `changes` and the retrieval date. The authors are
  the exercise's licence author plus the author history of every translation whose text we used, exactly as wger
  names them. The app shows this on the exercise detail and on the "Übungen: Quellen" page.
- **Changes are marked.** `changes: "adapted"` means rewritten into short steps (German in the "du" form), translated
  where wger had no usable German or English, with health claims and doses removed. CC BY-SA requires indicating
  changes. CC BY-SA 3.0 entries may be shared as adaptations under 4.0 (CC BY-SA 3.0 legal code § 4(b), "a later
  version of this License with the same License Elements").
- **No doses.** Seconds, repetitions and rounds never come from here. They come from sourced rules in `knowledge/`
  or from the person's own test.
- **Not a medical device.** No claims that an exercise prevents, relieves or treats pain, injury or illness, and no
  weight-loss claims. The test checks for the common words.
- **No coach-app content.** Never import or copy Freeletics exercises, workouts or plans (Freeletics T&C § 14).
  People can enter an exercise in their own words as an own exercise.
- **Our own entries** (`source.kind` `weekbeat`): written by us in our own words, with what we read in `basedOn`. Only
  for what wger does not have, such as learning to swim or the split squat jump. `equipment: ["pool"]` means it is practised in the water: such
  steps never become a set at home, part of a workout or a big challenge.
- **Muscles only from the source.** `primary` and `secondary` come from wger's muscle lists via the table below.
  An empty list means wger names none. `level` is only set where a source states it.
- **Variants:** `easierId` / `harderId` link entries only where one is an obvious regression of the other (e.g.
  knee push-up → push-up → decline push-up). `variantOf` names the main exercise of a family (e.g. every push-up
  variant points to `push-up`): built-in workouts start from the main exercise, its variants of the same level take
  turns with it (#105), and the variant of the day rotates at the person's level (#107).
- **`journeyOnly: true`** marks an exercise that is there for a journey only; built-in workouts never pick it.
- **Holds:** `hold: true` marks exercises held in one position (plank, side plank, hollow hold, wall sit), as their
  steps say. Repetition doses never apply to them, so built-in workouts (`core/workouts`) leave them out until a
  sourced hold dose exists.
- Images come later; each image's licence is checked separately.

## Journeys

A journey is a file `journeys/<id>.json` (`Journey` in `core/model/types.ts`): a name, one line on where it leads, an
area, the track instrument its sounds belong to, the knowledge rules it rests on, and its steps in order. To add one,
add the file; `journeys.test.ts` checks it and the app finds it by itself.

- A step names a library exercise, the sound it unlocks and a goal: `beat` (a better test than the person's own one, on
  a later day; repetitions, or seconds for a hold) or `practise` (sets on a few different days, for preparation).
- No numbers to reach, no norms and no hold times: none has a source. No journeys for pain, injuries or conditions.
- Missing exercises are added to `exercises.json` first, by the rules above.

## Own exercises and exercise packs

- **Own exercises** (`source.kind: "own"`) are stored on the device in the `customExercises` table and are part of
  export/import (export version 2; version 1 files still import). The person writes them in one language, so
  `name.de` and `name.en` hold the same text.
- **Packs** are JSON files that the app imports after checking them (`parseExercisePack` in
  `core/model/exercises.ts`):

  ```json
  { "format": "weekbeat-exercise-pack", "version": 1, "name": "…", "exercises": [ … ] }
  ```

  Every entry uses the `Exercise` schema with a `pack` or `wger` source: licence, authors, `changes` and an https
  link are required. A pack is rejected as a whole if any entry is invalid, reuses a library or own id, links an
  unknown variant, or points to Freeletics. Re-importing a pack updates its entries.

## Muscle groups

Plain groups shown in the app (`MUSCLE_GROUPS` in `core/model/types.ts`), mapped from wger's muscles
(`/api/v2/muscle/`, read 29.11.2026):

| Group        | wger muscles (id)                                         |
| ------------ | --------------------------------------------------------- |
| `abs`        | Rectus abdominis (6)                                      |
| `obliques`   | Obliquus externus abdominis (14)                          |
| `upperBack`  | Latissimus dorsi (12), Trapezius (9)                      |
| `chest`      | Pectoralis major (4)                                      |
| `shoulders`  | Anterior deltoid (2), Serratus anterior (3)               |
| `arms`       | Biceps brachii (1), Brachialis (13), Triceps brachii (5)  |
| `glutes`     | Gluteus maximus (8)                                       |
| `quads`      | Quadriceps femoris (10)                                   |
| `hamstrings` | Biceps femoris (11)                                       |
| `calves`     | Gastrocnemius (7), Soleus (15)                            |
| `lowerBack`  | none in wger; only set for own exercises                  |
| `hips`       | none in wger (no hip flexors); only set for own exercises |

Serratus anterior moves the shoulder blade, so it counts as `shoulders`. That grouping is our choice
(confidence medium).

## Attribution when you reuse this folder

Credit wger and the authors named in each entry's `source`, link the entry's `url`, name CC BY-SA 4.0 and say that
the text was adapted. Share your changes under CC BY-SA 4.0 as well.
