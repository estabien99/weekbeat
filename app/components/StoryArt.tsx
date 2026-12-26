import type { Id } from '../../core/index.ts';
import { BandBus } from './BandBus.tsx';
import { CaseBoard } from './CaseBoard.tsx';

/** The picture of a story with what the choices brought along. */
export function StoryArt({ storyId, finds }: { storyId: Id; finds: readonly string[] }) {
  return storyId === 'takt' ? <CaseBoard finds={finds} /> : <BandBus finds={finds} />;
}
