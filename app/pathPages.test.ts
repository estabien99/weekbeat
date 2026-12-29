import { describe, expect, it } from 'vitest';
import {
  BLOCK_HASH,
  blockHash,
  isBlockHash,
  isJourneyHash,
  isPathHash,
  journeyHash,
  padHash,
  pathIdFromHash,
  rhythmHash,
} from './pathPages.ts';

describe('block hash', () => {
  it('round-trips an exercise id', () => {
    expect(pathIdFromHash(blockHash('push-up'))).toBe('push-up');
    expect(pathIdFromHash(blockHash('own/ü 1'))).toBe('own/ü 1');
  });

  it('does the same for a skill and a routine', () => {
    expect(pathIdFromHash(journeyHash('bridge'))).toBe('bridge');
    expect(isJourneyHash(journeyHash('bridge'))).toBe(true);
    expect(pathIdFromHash(rhythmHash('mtb-balance'))).toBe('mtb-balance');
    expect(pathIdFromHash(padHash('collect:a/1'))).toBe('collect:a/1');
    expect(isPathHash(padHash('big'))).toBe(true);
    expect(pathIdFromHash('#/ich/spiel')).toBeUndefined();
  });

  it('reads no exercise from the bare page or a broken link', () => {
    for (const h of [BLOCK_HASH, `${BLOCK_HASH}/`, `${BLOCK_HASH}/%E0%A4%A`]) {
      expect(pathIdFromHash(h)).toBeUndefined();
      expect(isBlockHash(h)).toBe(true);
    }
    expect(isBlockHash('#/blockade')).toBe(false);
  });
});
