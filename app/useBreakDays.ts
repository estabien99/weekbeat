import { useState } from 'react';
import type { Id, IsoDate, SnackPart } from '../core/index.ts';
import type { Practice } from './plugIn.ts';
import type { WhenBreaks } from './whenDays.ts';

/** What the person has answered so far; until then the suggestion stands. */
interface Answer {
  routineId?: Id;
  on?: IsoDate[];
  part?: SnackPart;
}

/** Which short break, on which days and, if they like, when in the day (#288). */
export function useBreakDays(when: WhenBreaks | undefined) {
  const [answer, setAnswer] = useState<Answer>({});
  const routineId = answer.routineId ?? when?.breaks[0]?.id;
  const value: Practice | undefined =
    when && routineId
      ? { routineId, on: answer.on ?? when.suggested, ...(answer.part ? { part: answer.part } : {}) }
      : undefined;
  return { answer, setAnswer, value };
}
