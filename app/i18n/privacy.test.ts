import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';

/**
 * The date on the privacy page goes with its text (#174, #225). When the text changes, set `updated` in both
 * languages to the day of the change, then copy the new date and hash from the failing test into this table.
 */
const STATE = {
  de: { updated: 'Stand: 26. Dezember 2026', hash: '6c558209061fd85d' },
  en: { updated: 'Last updated: 26 December 2026', hash: 'c7e7f544a93c2d59' },
};

const stateOf = ({ updated, ...text }: { updated: string }) => ({
  updated,
  hash: createHash('sha256').update(JSON.stringify(text)).digest('hex').slice(0, 16),
});

describe('privacy page date', () => {
  it('is set anew whenever the text changes', () => {
    expect({ de: stateOf(de.privacy), en: stateOf(en.privacy) }).toEqual(STATE);
  });
});
