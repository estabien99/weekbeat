import { describe, expect, it } from 'vitest';
import { ME_HASH, ME_PARTS, SETTINGS_HASH, isSettingsHash, meHash, mePartFromHash } from './mePages.ts';

describe('pages behind "Ich"', () => {
  it('reads each page back from its address and nothing else', () => {
    for (const p of ME_PARTS) expect(mePartFromHash(meHash(p))).toBe(p);
    expect(mePartFromHash(ME_HASH)).toBeUndefined();
    expect(mePartFromHash(SETTINGS_HASH)).toBeUndefined();
    expect(mePartFromHash('#/ich/unbekannt')).toBeUndefined();
  });

  it('keeps older links working', () => {
    expect(mePartFromHash('#/ich/mischung')).toBe('sports');
    expect(isSettingsHash('#/einstellungen')).toBe(true);
    expect(isSettingsHash(SETTINGS_HASH)).toBe(true);
    expect(isSettingsHash(ME_HASH)).toBe(false);
  });
});
