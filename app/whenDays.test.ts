import { describe, expect, it } from 'vitest';
import { pathById, type PlannedSnack, type Profile } from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import type { JourneyData } from './journeyData.ts';
import { comingBreaks, whenBreaks, whenDays } from './whenDays.ts';

const today = '2026-11-20';
const profile = { id: 'p', restDays: [] as string[] } as unknown as Profile;
const journey = (id: string) => journeys.find((j) => j.id === id)!;
const none: JourneyData & { snacks: PlannedSnack[] } = { runs: [], sets: [], blocks: [], sessions: [], snacks: [] };

describe('when a skill goes into the week (#288)', () => {
  it('offers the next seven days, over the weekend too, with a day between the suggested ones', () => {
    const when = whenDays(journey('push-up'), profile, today, none)!;
    expect(when.exercise.id).toBe('incline-push-up');
    expect(when.days).toHaveLength(7);
    expect(when.days.at(-1)).toBe('2026-11-26');
    expect(when.suggested).toEqual(['2026-11-20', '2026-11-22']);
  });

  it('leaves rest days out and days that have it already', () => {
    const snack = { id: 's', profileId: 'p', exerciseId: 'incline-push-up', journeyId: 'push-up', on: '2026-11-21' };
    const free = { ...profile, restDays: ['2026-11-23'] };
    const when = whenDays(journey('push-up'), free, today, { ...none, snacks: [snack] })!;
    expect(when.has).toEqual(['2026-11-21']);
    expect(when.suggested).toEqual(['2026-11-24']);
  });

  it('goes on where a resting skill was, and has nothing for the pool', () => {
    const run = {
      id: 'r',
      profileId: 'p',
      journeyId: 'push-up',
      startedOn: '2026-11-01',
      knownStepIds: [journey('push-up').steps[0]!.id],
      resting: true,
    };
    expect(whenDays(journey('push-up'), profile, today, { ...none, runs: [run] })!.exercise.id).toBe('knee-push-up');
    expect(whenDays(journey('swimming'), profile, today, none)).toBeUndefined();
  });
});

describe('when short breaks go into the week (#288)', () => {
  const path = (id: string) => pathById(id)!;
  const pause = (on: string): PlannedSnack => ({ id: on, profileId: 'p', routineId: 'brisk-walk', on });

  it('suggests as many days as the step asks for, spread out', () => {
    const when = whenBreaks(path('active-breaks'), profile, today, [])!;
    expect(when.breaks.map((b) => b.id)).toEqual(['brisk-walk', 'stretch-standing', 'stairs']);
    expect(when.suggested).toEqual(['2026-11-20', '2026-11-22', '2026-11-24']);
    expect(whenBreaks(path('active-breaks'), profile, today, [], 1)!.suggested).toHaveLength(5);
    const stairs = whenBreaks(path('stair-snacks'), profile, today, [])!;
    expect([stairs.breaks.map((b) => b.id), stairs.suggested.length]).toEqual([['stairs'], 2]);
    expect(whenBreaks(path('strength-basics'), profile, today, [])).toBeUndefined();
  });

  it('leaves out rest days, a pause and what is there already', () => {
    const off = { ...profile, restDays: ['2026-11-22'], pausedUntil: '2026-11-20' } as Profile;
    const when = whenBreaks(path('active-breaks'), off, today, [pause('2026-11-24')])!;
    expect([when.has, when.suggested]).toEqual([['2026-11-24'], ['2026-11-21', '2026-11-26']]);
    const all = [pause('2026-11-19'), pause('2026-11-21')];
    expect(comingBreaks(all, today).map((s) => s.on)).toEqual(['2026-11-21']);
  });
});
