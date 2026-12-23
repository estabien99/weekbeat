# Sources of the exercise library

| Source                                                                                  | Used for                                                       | How it was checked                                                                                                                                                                                                                                                                                                                                                                    | Confidence                                          |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| [wger exercise API](https://wger.de/api/v2/exerciseinfo/)                               | 54 entries in `exercises.json`: steps (adapted), muscles, uuid | All 979 entries read 29.11.2026; push-up variants re-read 01.12.2026; all 979 read again 02.12.2026 for band, kettlebell and dumbbell (#105); all 988 entries read 23.12.2026 for the first journeys (#139). Picked from bodyweight, mat, chair, wall, band, kettlebell and dumbbell entries whose text has real steps. Licence and author history read per entry and per translation | medium (crowd-sourced; muscle lists checked by eye) |
| [wger muscles](https://wger.de/api/v2/muscle/)                                          | Muscle-group mapping (README)                                  | 15 muscles read 29.11.2026                                                                                                                                                                                                                                                                                                                                                            | high (that the list is complete)                    |
| [CC BY-SA 4.0 legal code](https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt) | `LICENSE`                                                      | Downloaded 29.11.2026                                                                                                                                                                                                                                                                                                                                                                 | high                                                |
| [CC BY-SA 3.0 legal code](https://creativecommons.org/licenses/by-sa/3.0/legalcode)     | Sharing BY-SA 3.0 adaptations under 4.0                        | § 4(b) read 29.11.2026 (see #63)                                                                                                                                                                                                                                                                                                                                                      | high                                                |

## Notes

- Some wger texts were left out because they make health claims ("relieve back pain", "lose weight") or have no
  steps. Front Plank (1307), Bodyweight Squat HD (1312) and Jumping Jack HD (1314) were replaced by entries with steps.
- `prisoner-squat` (1208): the closing hop of the source was left out. `glute-bridge` (265) and `figure-four`
  (1869) and `hip-flexor-stretch` (1867): German written from the English text, because wger's German entry
  describes another exercise or is missing.
- Band, kettlebell and dumbbell (#105, read 02.12.2026): 15 entries. Dumbbell: `goblet-squat` (203),
  `dumbbell-shoulder-press` (567), `alternating-biceps-curl` (1012), `dumbbell-floor-press` (1084),
  `dumbbell-bent-over-row` (2762), `renegade-row` (490), `overhead-triceps-extension` (211), `single-leg-deadlift`
  (1736). Kettlebell: `kettlebell-swing` (331), `kettlebell-deadlift` (1003), `kettlebell-lunge` (1734). Band:
  `band-pull-apart` (1380), `banded-clamshell` (1842), `seated-band-row` (2635), `monster-walk` (2665).
- Changes there: `dumbbell-shoulder-press` combines the English steps (seated on a bench) with the German notes
  (seated or standing, elbows no lower than shoulder height). `dumbbell-floor-press`: "explosively" left out.
  `kettlebell-deadlift`: the tip about injuries left out. `kettlebell-lunge`: "safer for your knees" left out.
  `single-leg-deadlift` and `monster-walk`: "desired/prescribed number" of repetitions or steps left out;
  `monster-walk` also drops the harder ankle variant. `seated-band-row`: the sentence on when the row is useful left
  out.
- German written from the English text: `seated-band-row` and `monster-walk` (no German entry in wger) and
  `renegade-row` (490): the exercise and its English text are CC0, wger's German translation is CC BY-SA 4.0, so
  only the CC0 English text was used and the entry keeps CC0 with its English author.
- `band-pull-apart` (1380): wger lists no muscles, so `primary` and `secondary` stay empty.
- Left out (no real steps, only a description, health claims, or equipment the steps don't use): among others
  Kettlebell Swing 960, kettlebell sumo deadlift 1612, Kettlebell One Legged Deadlift 1641, Hip Airplane 2447 (listed
  with a kettlebell, but the steps use none), Dumbbell Romanian Deadlift 1652, Dumbbell Hip Thrust 1642, Lateral
  Raises 348, face pulls 1732 ("improves posture"), rubber band glute kickback 1613, Quadruped Hip Abduction 1915
  (band optional).
- Yoga and Pilates: wger labels no Pilates entries, and its only yoga-labelled entry with steps (Cow-cat, 1244) is
  already `cat-cow`; child's pose and cobra are in as well. Back bridge (1263) was left out (health claims). More
  yoga and Pilates needs further free sources, each with its licence and provenance recorded here before use (#105).
- Push-up variants (#107, 01.12.2026): `incline-push-up` (1111) has no steps in wger, only what the variant is
  (upper body raised); its steps are our own, written from that description, and the entry is marked `adapted`.
  `close-grip-push-up` (1086): "push back up explosively" left out. `decline-push-up` (1112): the closing advice
  was shortened to "start with a height that suits your strength". `three-point-push-up` (1209): "about five
  centimetres" became "a little". Wall push-up (713) was left out (no steps). Nothing was taken from Freeletics.
- First journeys (#139, read 23.12.2026): `cat-plank` (1911), `plank-reach` (1766), `wrist-rocks` (2680), `pike-hold`
  (2691), `pike-push-up` (454), `wall-handstand` (711), `handstand` (1516), all CC BY-SA 4.0.
  - `wall-handstand`: wger only says what it is (a handstand against a wall, chest facing it). The steps are our own,
    written from that description. wger lists no muscles, so none are named.
  - `handstand`: steps from the short text (press the arms into the ground, tighten core and glutes); the line on free
    space and a steady wall handstand first is our own.
  - `pike-hold`: "hold for up to 30 seconds" and the notes on recording left out (no source for a hold time); the stop
    rule now names the position only.
  - `wrist-rocks`: "pain-free" became "as far as it feels comfortable", the mobility claim was left out. German for
    `wrist-rocks` and `pike-hold` written from the English text (no German entry).
  - `pike-push-up` and `plank-reach` are `journeyOnly`: built-in workouts and the push-up rotation stay as they were.
  - Not in wger with usable steps: a plank on the knees, walking up the wall, crow pose.
- The order of a journey's steps (`journeys/*.json`) is our own choice from the exercises' descriptions (confidence
  low); no source for a fixed order was looked for. People can skip steps they already know.
- Rejected sources (licence and provenance read 02.12.2026, #105), so nobody checks them again: free-exercise-db (text
  matches bodybuilding.com, the public-domain dedication is not by the author), exercemus/exercises (wger plus the same
  text), zohar-ui/open-exercise-db (merged from those, no provenance per entry, rehab content).
