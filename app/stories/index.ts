import type { Story } from '../../core/index.ts';
import { bandtour } from './bandtour.ts';
import { takt } from './takt.ts';

/** Stories to choose from, in the order they are shown. */
export const STORIES: readonly Story[] = [bandtour, takt];
