import { describe, expect, it } from 'vitest';
import { journeys } from '../exercises/journeys/index.ts';
import { FIRST_JOURNEY, gearFits, surpriseJourney } from './surpriseJourney.ts';

const by = (id: string) => journeys.find((j) => j.id === id)!;

describe('pick one for me', () => {
  it('starts with a journey that needs no equipment', () => {
    expect(gearFits(by(FIRST_JOURNEY), [])).toBe(true);
  });

  it('knows what each journey needs', () => {
    expect(gearFits(by('kettlebell'), [])).toBe(false);
    expect(gearFits(by('kettlebell'), ['kettlebell'])).toBe(true);
    expect(gearFits(by('climbing-grip'), ['kettlebell'])).toBe(false);
    expect(gearFits(by('evening'), [])).toBe(true);
  });

  it('never picks the shown one, one already started or one the equipment is missing for', () => {
    const runs = [{ journeyId: 'evening' }];
    for (let i = 0; i < 100; i++) {
      const j = surpriseJourney(journeys, runs, [], 'bridge', () => i / 100)!;
      expect(['bridge', 'evening', 'kettlebell', 'pull-up', 'rope']).not.toContain(j.id);
    }
  });

  it('has nothing left when everything is started', () => {
    const runs = journeys.map((j) => ({ journeyId: j.id }));
    expect(surpriseJourney(journeys, runs, [], 'x')).toBeUndefined();
  });
});
