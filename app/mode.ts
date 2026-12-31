import type { Profile } from '../core/index.ts';
import { isPlain } from './plain.ts';

/**
 * How much Weekbeat does (#358), read from what is saved anyway: "simple" is the plain mode, "hand" the style with the
 * person's own goals, and in every other case Weekbeat leads.
 */
export const MODES = ['simple', 'smart', 'hand'] as const;
export type Mode = (typeof MODES)[number];

export const modeOf = (profile: Pick<Profile, 'game' | 'style'>): Mode =>
  isPlain(profile) ? 'simple' : profile.style === 'personal' ? 'hand' : 'smart';
