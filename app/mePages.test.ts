import { describe, expect, it } from 'vitest';
import { ME_HASH, ME_PARTS, meHash, mePartFromHash } from './mePages.ts';

describe('pages behind "Ich"', () => {
  it('reads each page back from its address and nothing else', () => {
    for (const p of ME_PARTS) expect(mePartFromHash(meHash(p))).toBe(p);
    expect(mePartFromHash(ME_HASH)).toBeUndefined();
    expect(mePartFromHash('#/ich/unbekannt')).toBeUndefined();
  });
});
