import { describe, expect, it } from 'vitest';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import {
  FIRST_JOURNEY,
  gearFits,
  journeysFor,
  missingGear,
  suggestJourneys,
  surpriseJourney,
} from './surpriseJourney.ts';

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
      expect(['bridge', 'evening', 'kettlebell', 'pull-up', 'rope', 'swimming']).not.toContain(j.id);
    }
  });

  it('has nothing left when everything is started', () => {
    const runs = journeys.map((j) => ({ journeyId: j.id }));
    expect(surpriseJourney(journeys, runs, [], 'x')).toBeUndefined();
  });
});

describe('the few journeys shown first', () => {
  const ids = (hobbies: string[], runs: string[] = []) =>
    suggestJourneys(
      journeys,
      runs.map((journeyId) => ({ journeyId })),
      [],
      hobbies,
    ).map((j) => j.id);

  it('starts with what goes with the sports, each once', () => {
    expect(ids(['mtb', 'cycling', 'day-hike'])).toEqual(['out-of-the-saddle', 'sure-footed', 'evening']);
    expect(ids(['swimming-laps'])[0]).toBe('swimming');
    expect(ids(['yoga'])).not.toContain('swimming');
    expect(ids(['day-hike', 'boxing'])).toEqual(['sure-footed', 'round-one', 'evening']);
  });

  it('never runs dry before three for a new person without equipment', () => {
    for (const h of ['mtb', 'day-hike', 'trekking', 'sport-climbing', 'boxing', 'yoga'])
      expect(ids([h])).toHaveLength(3);
  });

  it('leaves out what is started or needs equipment that is missing', () => {
    expect(ids(['bouldering'])).not.toContain('climbing-grip');
    expect(ids(['mtb'], ['out-of-the-saddle', 'push-up'])).toEqual(['trunk', 'plank', 'evening']);
  });

  it('goes with every kind of sport, and not with the push-up for nearly everyone (#288)', () => {
    const firsts = activityCatalogue.map((a) => ids([a.id])[0]);
    expect(firsts).not.toContain('push-up');
    expect(ids(['jogging'])[0]).toBe('sure-footed');
    expect(ids(['dancing'])[0]).toBe('deep-squat');
    for (const a of activityCatalogue)
      for (const id of journeysFor([a.id])) expect(by(id), `${a.id}: ${id}`).toBeDefined();
    // Standing on one leg is no idea for a wheelchair sport; the skill made for sitting is (#354).
    expect(journeysFor(['wheelchair-tennis'])).toEqual(['strong-seated']);
  });

  it('says what is missing at home', () => {
    expect(missingGear(by('kettlebell'), [])).toEqual(['kettlebell']);
    expect(missingGear(by('kettlebell'), ['kettlebell'])).toEqual([]);
  });
});
