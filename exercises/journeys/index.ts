import type { Journey } from '../../core/model/types.ts';

/**
 * Every journey file in this folder (#139). A new journey is a new JSON file, nothing else: it is found here, checked
 * by journeys.test.ts and shown in the app.
 */
const files = import.meta.glob<Journey>('./*.json', { eager: true, import: 'default' });

export const journeys: readonly Journey[] = Object.values(files).sort((a, b) => a.id.localeCompare(b.id));
