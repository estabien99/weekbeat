# Sources of the exercise library

| Source                                                                                  | Used for                                                       | How it was checked                                                                                                                                                                                                 | Confidence                                          |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| [wger exercise API](https://wger.de/api/v2/exerciseinfo/)                               | 32 entries in `exercises.json`: steps (adapted), muscles, uuid | All 979 entries read 29.11.2026; push-up variants re-read 01.12.2026. Picked from bodyweight, mat, chair and wall entries whose text has real steps. Licence and author history read per entry and per translation | medium (crowd-sourced; muscle lists checked by eye) |
| [wger muscles](https://wger.de/api/v2/muscle/)                                          | Muscle-group mapping (README)                                  | 15 muscles read 29.11.2026                                                                                                                                                                                         | high (that the list is complete)                    |
| [CC BY-SA 4.0 legal code](https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt) | `LICENSE`                                                      | Downloaded 29.11.2026                                                                                                                                                                                              | high                                                |
| [CC BY-SA 3.0 legal code](https://creativecommons.org/licenses/by-sa/3.0/legalcode)     | Sharing BY-SA 3.0 adaptations under 4.0                        | § 4(b) read 29.11.2026 (see #63)                                                                                                                                                                                   | high                                                |

## Notes

- Some wger texts were left out because they make health claims ("relieve back pain", "lose weight") or have no
  steps. Front Plank (1307), Bodyweight Squat HD (1312) and Jumping Jack HD (1314) were replaced by entries with steps.
- `prisoner-squat` (1208): the closing hop of the source was left out. `glute-bridge` (265) and `figure-four`
  (1869) and `hip-flexor-stretch` (1867): German written from the English text, because wger's German entry
  describes another exercise or is missing.
- Further free sources (yoga, Pilates, band, kettlebell, dumbbell) still need checking, each with its licence and
  provenance recorded here before use.
- Push-up variants (#107, 01.12.2026): `incline-push-up` (1111) has no steps in wger, only what the variant is
  (upper body raised); its steps are our own, written from that description, and the entry is marked `adapted`.
  `close-grip-push-up` (1086): "push back up explosively" left out. `decline-push-up` (1112): the closing advice
  was shortened to "start with a height that suits your strength". `three-point-push-up` (1209): "about five
  centimetres" became "a little". Wall push-up (713) was left out (no steps). Nothing was taken from Freeletics.
