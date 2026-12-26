import { useLiveQuery } from 'dexie-react-hooks';
import { storyState, type Profile, type StoryState } from '../core/index.ts';
import { db } from './db.ts';
import { STORIES } from './stories/index.ts';

export const ADVENTURE_HASH = '#/abenteuer';

/** Where the person's story is; `null` without one, undefined while the logs load. */
export function useStory(profile: Profile): StoryState | null | undefined {
  const logs = useLiveQuery(() => db.loggedActivities.where('profileId').equals(profile.id).toArray(), [profile.id]);
  return logs && (storyState(profile, STORIES, logs) ?? null);
}
