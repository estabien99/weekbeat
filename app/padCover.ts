import { pathById } from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import type { Cover } from './components/ui/RecordCover.tsx';
import { journeyRecord, routineRecord, sportRecord } from './crate.ts';
import type { Pad } from './mixer.ts';

/** What plays on the stage has the cover it has everywhere else. */
export function coverOfPad(pad: Pad): Cover {
  const drawn = (drawing: string): Cover => ({ id: pad.id, drawing });
  switch (pad.kind) {
    case 'sport': {
      const activity = activityCatalogue.find((a) => a.id === pad.activityIds?.[0]);
      return activity ? sportRecord(activity) : drawn('strength');
    }
    case 'skill': {
      const journey = journeys.find((j) => j.name.de === pad.name.de);
      return journey ? journeyRecord(journey) : drawn('strength');
    }
    case 'rhythm': {
      const path = pathById(pad.enrollment.pathId);
      return path ? routineRecord(path) : drawn('routine');
    }
    case 'long':
      return drawn('big');
    case 'block':
      return drawn('block');
    case 'story':
      return drawn('story');
    default:
      return drawn('routine');
  }
}
