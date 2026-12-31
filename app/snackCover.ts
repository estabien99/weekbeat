import type { JourneyFocus, PlannedSnack } from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import type { Cover } from './components/ui/RecordCover.tsx';
import { stepOf } from './aimWeek.ts';
import { journeyRecord } from './crate.ts';

type Snack = Pick<PlannedSnack, 'exerciseId' | 'routineId'>;

/** Practises a step of the skill being learned. */
export const isPractice = (s: Snack, focus: JourneyFocus | undefined): boolean =>
  !!focus && s.routineId === undefined && stepOf(focus.journeyId)(s.exerciseId);

/** A step carries the cover of its journey, so it is found again in Entdecken; anything else short has the plain disc. */
export function exerciseCover(s: Snack, focus: JourneyFocus | undefined): Cover {
  const journey = isPractice(s, focus) && journeys.find((j) => j.id === focus!.journeyId);
  return journey ? journeyRecord(journey) : { id: `short:${s.routineId ?? s.exerciseId}`, drawing: 'routine' };
}
