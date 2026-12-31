# Sources of the exercise library

| Source                                                                                  | Used for                                                        | How it was checked                                                                                                                                                                                                                                                                                                                                                                                                                         | Confidence                                          |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| [wger exercise API](https://wger.de/api/v2/exerciseinfo/)                               | 121 entries in `exercises.json`: steps (adapted), muscles, uuid | All 979 entries read 29.11.2026; push-up variants re-read 01.12.2026; all 979 read again 02.12.2026 for band, kettlebell and dumbbell (#105); all 988 entries read 23.12.2026 for the journeys (#139); all 990 read 29.12.2026 for exercises without gear (#105). Picked from bodyweight, mat, chair, wall, band, kettlebell and dumbbell entries whose text has real steps. Licence and author history read per entry and per translation | medium (crowd-sourced; muscle lists checked by eye) |
| [wger muscles](https://wger.de/api/v2/muscle/)                                          | Muscle-group mapping (README)                                   | 15 muscles read 29.11.2026                                                                                                                                                                                                                                                                                                                                                                                                                 | high (that the list is complete)                    |
| [CC BY-SA 4.0 legal code](https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt) | `LICENSE`                                                       | Downloaded 29.11.2026                                                                                                                                                                                                                                                                                                                                                                                                                      | high                                                |
| [CC BY-SA 3.0 legal code](https://creativecommons.org/licenses/by-sa/3.0/legalcode)     | Sharing BY-SA 3.0 adaptations under 4.0                         | § 4(b) read 29.11.2026 (see #63)                                                                                                                                                                                                                                                                                                                                                                                                           | high                                                |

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
- Strength journeys (#139, read 23.12.2026): `chair-squat` (977), `split-squat` (991), `bulgarian-split-squat` (988),
  `one-leg-chair-squat` (1948), `one-leg-squat` (1020), `scapula-pull` (1435), `inverted-row` (1219), `jumping-pull-up`
  (2748), `negative-pull-up` (2730), `pull-up` (475), `floor-dip` (1000), `bench-dip` (197), `bar-support` (2694), `dip`
  (194), `l-sit-feet-down` (1853), `tuck-l-sit` (1704), `l-sit` (1852), `straddle-l-sit` (1847), `frog-pump` (2779),
  `bridge-hold` (292), `bridge-leg-extension` (1906), `single-leg-bridge` (1913), `active-hang` (2690),
  `chin-over-bar-hold` (2731), `chin-up-hold` (1282), `towel-hang` (2732). Except the holds, all are `journeyOnly`, so
  built-in workouts stay as they were.
  - Hold times, "aiming for five seconds" and "a 1 count" left out (no source for a dose). "As long as you can" and "for as
    long as required" became a stop rule or were left out.
  - `chair-squat`: the barbell variant and the claim about bone density left out. `active-hang`: the stop rule names grip
    and shoulders only. `towel-hang`: the arm-wrestling claim left out.
  - `bench-dip` and `dip`: "as low as possible" became "only as low as you can control". `pull-up`: pulling behind the neck
    left out.
  - `l-sit-feet-down`: wger only says what it is (an L-sit with the feet on the floor). The steps are our own, written from
    that description and the L-sit's steps.
  - "Secure", "sturdy" and "stable" for bars, chairs and benches, stepping back onto the chair in time, and how to grip the
    towels are our own additions.
  - Left and right are separate entries in wger; we use one of each pair with `sides: "each"`.
  - German written from the English text (no German entry): `scapula-pull`, `jumping-pull-up`, `negative-pull-up`,
    `bar-support`, `frog-pump`, `single-leg-bridge`, `l-sit-feet-down`, `active-hang`, `chin-over-bar-hold`,
    `chin-up-hold`, `towel-hang`. English written from the German text: `dip` (the English entry has no steps).
  - Left out: Supported Split Squat 2557 (no author named, so it can't be attributed), Chin Up 152 and Single Leg Glute
    Bridge 1740 (no steps), Deadhang 182 (on a climbing edge), Shrimp Squat 1739 (no steps).
  - wger lists no main muscles for `towel-hang`, so `primary` stays empty.
- Balance, mobility and rope journeys (#139, read 23.12.2026): `marching-knees` (1965), `one-leg-stand-eyes-closed`
  (2667), `ankle-rocks` (1804), `supported-deep-squat` (2696), `squat-sky-reach` (2528), `hindu-squat` (291),
  `lying-hamstring-stretch` (2761), `elephant-walk` (1391), `toe-touch` (1390), `sit-and-reach` (1394), `couch-stretch`
  (2525), `crossed-leg-reach` (1400), `front-split` (2527), `butterfly-stretch` (1843), `frog-stretch` (1844),
  `horse-stance` (1846), `standing-pancake` (1396), `seated-pancake` (1845), `thread-the-needle` (2776),
  `quadruped-rotation` (1028), `wall-shoulder-stretch` (2693), `shoulder-pass-through` (1081), `pogo-jump` (2768),
  `rope-jump` (993). Except the holds, all are `journeyOnly`.
  - Stretches have the goal `practise`, not `beat`: a "better" stretch is not something to push for. "As far as possible"
    became "as far as is comfortable".
  - Hold times ("3 to 5 seconds", "a couple of seconds", "for the prescribed time") left out or "briefly".
  - `one-leg-stand-eyes-closed`: the line on rehabilitation left out. `marching-knees`: the claims left out.
    `seated-pancake`: "knees locked" left out. `shoulder-pass-through`: widening the grip is our own addition.
    `ankle-rocks`: wger does not say how to stand; that line is our own.
  - Left and right are separate entries for `quadruped-rotation` (1028, 1029); we use one with `sides: "each"`.
  - German written from the English text (no German entry): `one-leg-stand-eyes-closed`, `supported-deep-squat`,
    `squat-sky-reach`, `couch-stretch`, `front-split`, `thread-the-needle`, `wall-shoulder-stretch`, `pogo-jump`.
  - Left out: Frog stand 1238 (its steps contradict each other), Adductor Rock Backs 2614 and Elevated Hamstring Stretch
    2615 (no author named), Shinbox IR Stretch 1884 (claim about the back), running entries 319, 527, 529, 908 and 2670
    (no real steps, or a dose without a source). No sun salutation, downward dog or tree pose in wger.
- The order of a journey's steps (`journeys/*.json`) is our own choice from the exercises' descriptions (confidence
  low); no source for a fixed order was looked for. People can skip steps they already know.
- Forks (`fork` in `journeys/*.json`, owner decision 23.12.2026): a skill and a weekly rhythm together open two
  directions. Which exercises make a direction is our own choice (confidence low), as with the order. The rhythm is a
  step of an existing path, so its number of days and weeks has that step's sources in `knowledge/`.
- Swimming journey (#230, read 29.12.2026): `crawl-*` and `swim-200/400/800` are ours, wger has no swimming technique.
  Read before writing: Swim England "Teaching the four strokes" (order: body position, legs, arms, breathing, timing),
  its front crawl pages (swimming.org), the Swim Wales drill progressions and the STA front crawl teaching sheet. No
  sentence or drill sheet was copied. The distances are those of the German swimming badges
  ([DLRG](https://www.dlrg.de/informieren/ausbildung/schwimmabzeichen/)). No controlled study on adults learning
  front crawl was found, so the order has confidence low and the days per step are our own choice.
- Without gear (#105, read 29.12.2026), so that guided workouts vary more: `reverse-snow-angel` (1215),
  `butterfly-superman` (1908), `arm-raises-tyi` (1606), `scapular-push-up` (2681), `self-resisted-curl` (2780),
  `good-morning` (1392), `arabesque` (1141), `calf-raise` (1021), `sumo-squat` (632), `kneeling-kickback` (990),
  `heel-touches` (1411), `side-plank-dips` (1288), `toe-taps` (1425), and as cardio `burpee` (998), `mountain-climber`
  (996), `high-knees` (983), `squat-jump` (2769). All CC BY-SA 4.0.
  - Left out of the texts: hold times ("three seconds", "one second"), "for the desired number", the claims on posture and
    strain on the lower back, and the barbell in `sumo-squat`. `sumo-squat`: "if you can" for the depth is our own
    addition. `calf-raise`: the stable step and holding on are our own additions; the English "right leg" and "left leg"
    entries are one here with `sides: "each"`. `side-plank-dips`: lifting the hips first is our own addition.
    `squat-jump`: "as high as possible" left out.
  - wger lists no muscles for `burpee`, `mountain-climber` and `high-knees`, so none are named.
  - German written from the English text (no German entry): `butterfly-superman`, `scapular-push-up`,
    `self-resisted-curl`, `squat-jump`.
  - `split-squat-jump` is ours: wger has none. Read before writing: the bodyweight protocol of Archila et al. 2021
    (names the move, no steps) and wger's split squat (991). No muscles named.
  - `floor-dip` and `split-squat` are no longer `journeyOnly`: they suit built-in workouts as they are.
  - Left out: Body-Ups 112, Hindu Pushups 1080, Push-up rotations 985 and Isometric Wipers 314 (harder than the push-up
    they would stand in for, no easier version in the source), Diamond 386 and Triceps push up 2684 (close to
    `close-grip-push-up`), Trap-3 Raise 1834, Wall Angels 1679, Cossack squat 1407 and Double Leg Calf Raise 1243 (no
    steps, or too small a load), Deadbug 178 (quotes a magazine article, `toe-taps` is the same movement), Towel Superman
    1455 and Single-Arm Backpack Row 2773 (need a towel or a packed backpack, which the app has no word for yet), Dragon
    squat 1201 (awkward first leg exercise for beginners), Quadruped Arm and Leg Raise 957 (same as `bird-dog`).
- Rejected sources (licence and provenance read 02.12.2026, #105), so nobody checks them again: free-exercise-db (text
  matches bodybuilding.com, the public-domain dedication is not by the author), exercemus/exercises (wger plus the same
  text), zohar-ui/open-exercise-db (merged from those, no provenance per entry, rehab content).
- Two skills of our own (#354, 31.12.2026). wger has no entries for them, so the steps are ours (`source.kind: "weekbeat"`):
  - `floor-get-up`: the order (one knee, both knees, all fours, side-sitting, lying, and back up the same way) is Table 1 of
    Kubik et al. 2025, open access, CC BY 4.0, read in full text. The trial had 26 care home residents over 65 for seven
    weeks and found no clear gain in strength, so the app only takes the order from it and claims nothing. Ours, not sourced:
    the chair to hold on to and getting up without hands as the last step. It is a skill for everyone, not a programme for
    people after a fall.
  - `strong-seated`: the NHS page for wheelchair users (reviewed 22.12.2022) names strength on two or more days, pulling
    movements for the back and resistance bands at home, but no exercises with steps and no numbers. Ours, not sourced: which
    exercises, their order, more pulling than pushing, the fixed anchor and the brakes.
