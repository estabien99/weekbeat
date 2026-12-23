import { describe, expect, it } from 'vitest';
import { BLOCK_HASH, blockExerciseFromHash, blockHash, isBlockHash } from './pathPages.ts';

describe('block hash', () => {
  it('round-trips an exercise id', () => {
    expect(blockExerciseFromHash(blockHash('push-up'))).toBe('push-up');
    expect(blockExerciseFromHash(blockHash('own/ü 1'))).toBe('own/ü 1');
  });

  it('reads no exercise from the bare page or a broken link', () => {
    for (const h of [BLOCK_HASH, `${BLOCK_HASH}/`, `${BLOCK_HASH}/%E0%A4%A`]) {
      expect(blockExerciseFromHash(h)).toBeUndefined();
      expect(isBlockHash(h)).toBe(true);
    }
    expect(isBlockHash('#/blockade')).toBe(false);
  });
});
