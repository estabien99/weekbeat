import { useLiveQuery } from 'dexie-react-hooks';
import type { StepPicture } from '../core/index.ts';
import { db } from './db.ts';

/** The person's pictures for a journey, by step; undefined while loading. */
export function useStepPictures(
  profileId: string,
  journeyId: string | undefined,
): Map<string, StepPicture> | undefined {
  return useLiveQuery(async () => {
    const own = await db.stepPictures.where('profileId').equals(profileId).toArray();
    return new Map(own.filter((p) => p.journeyId === journeyId).map((p) => [p.stepId, p]));
  }, [profileId, journeyId]);
}
