import type { Exercise } from '../core/model/types.ts';
import exercises from './exercises.json' with { type: 'json' };

/** Curated exercise library (CC BY-SA 4.0, see exercises/README.md). */
export const exerciseLibrary = exercises as Exercise[];
