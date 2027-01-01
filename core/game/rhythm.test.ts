import { describe, expect, it } from 'vitest';
import { journeys } from '../../exercises/journeys/index.ts';
import { PATHS } from '../paths/catalogue.ts';
import { rhythmPathOf } from './rhythm.ts';

const journey = (id: string) => journeys.find((j) => j.id === id)!;

describe('rhythmPathOf (#177)', () => {
  it('gives every journey but the seated one a rhythm people can take, the fork’s own where there is one', () => {
    for (const j of journeys.filter((x) => x.id !== 'strong-seated')) {
      const path = PATHS.find((p) => p.id === rhythmPathOf(j, []));
      expect(path, j.id).toBeDefined();
      expect(path!.kind).not.toBe('micro');
      if (j.fork) expect(path!.id).toBe(j.fork.rhythm.pathId);
    }
  });

  it('brings none that is made for standing to a seated journey or a wheelchair sport (#398)', () => {
    expect(rhythmPathOf(journey('strong-seated'), [])).toBeUndefined();
    for (const hobby of ['wheeling', 'handbike', 'wheelchair-basketball'])
      for (const j of journeys) expect(rhythmPathOf(j, [hobby])).toBeUndefined();
  });

  it('gives the MTB rhythm only to people who ride (#398)', () => {
    expect(rhythmPathOf(journey('squat'), ['pilates'])).toBe('strength-basics');
    expect(rhythmPathOf(journey('squat'), ['mtb'])).toBe('mtb-balance');
  });
});
