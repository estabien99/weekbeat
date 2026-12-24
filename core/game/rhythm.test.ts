import { describe, expect, it } from 'vitest';
import { journeys } from '../../exercises/journeys/index.ts';
import { PATHS } from '../paths/catalogue.ts';
import { rhythmPathOf } from './rhythm.ts';

describe('rhythmPathOf (#177)', () => {
  it('gives every journey a weekly rhythm people can take, the fork’s own where there is one', () => {
    for (const j of journeys) {
      const path = PATHS.find((p) => p.id === rhythmPathOf(j));
      expect(path, j.id).toBeDefined();
      expect(path!.kind).not.toBe('micro');
      if (j.fork) expect(path!.id).toBe(j.fork.rhythm.pathId);
    }
  });
});
