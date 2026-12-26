import { describe, expect, it } from 'vitest';
import de from './i18n/de.json' with { type: 'json' };
import en from './i18n/en.json' with { type: 'json' };
import { TOUR_STOPS, tourStop } from './tour.ts';

describe('tourStop (#205)', () => {
  it('gives every level a stop, and the world tour goes on', () => {
    expect(tourStop(1)).toEqual({ stop: 'rehearsal', index: 0 });
    expect(tourStop(3).stop).toBe('cellar');
    expect(tourStop(10)).toEqual({ stop: 'stadium', index: 9 });
    expect(tourStop(11)).toEqual({ stop: 'world', index: 10, concert: 1 });
    expect(tourStop(14)).toEqual({ stop: 'world', index: 10, concert: 4 });
  });

  it('has a name and a joke of each tone for every stop', () => {
    for (const texts of [de, en]) {
      expect(Object.keys(texts.tour.stops)).toEqual([...TOUR_STOPS]);
      expect(texts.jokes.tour.light).toHaveLength(TOUR_STOPS.length);
      expect(texts.jokes.tour.cheeky).toHaveLength(TOUR_STOPS.length);
    }
  });
});
