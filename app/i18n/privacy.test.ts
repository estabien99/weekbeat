import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';

/**
 * The date on the privacy page goes with its text (#174, #225). When the text changes, set `updated` in both
 * languages to the day of the change, then copy the new date and hash from the failing test into this table.
 */
const STATE = {
  de: { updated: 'Stand: 1. Januar 2027', hash: '9c98ffe70ea6865e' },
  en: { updated: 'Last updated: 1 January 2027', hash: '4bf567cf2150bb8f' },
};

const stateOf = async ({ updated, ...text }: { updated: string }) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(text)));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { updated, hash: hex.slice(0, 16) };
};

describe('privacy page date', () => {
  it('is set anew whenever the text changes', async () => {
    expect({ de: await stateOf(de.privacy), en: await stateOf(en.privacy) }).toEqual(STATE);
  });
});
