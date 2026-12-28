import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import type { PlannedSession } from '../model/types.ts';
import { gym, input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import type { PlanInput } from './types.ts';

/** Activities share the week (#134): liking MTB and the gym must not give three of one and one of the other. */
const four = (hobbies: string[], over: Partial<PlanInput> = {}) =>
  planWeek(
    input({
      profiles: [profile({ hobbies, goals: [{ kind: 'sessions', target: 4 }] })],
      programmes: [],
      anchors: [],
      exercises: exerciseLibrary,
      ...over,
    }),
  ).proposals.map((p) => p.session.activityTypeId);
const count = (ids: string[], id: string) => ids.filter((x) => x === id).length;

describe('balance between activities', () => {
  it('shares the week between MTB and strength when the gym has no place yet', () => {
    const ids = four(['mtb', 'weight-training'], { places: [] });
    expect(count(ids, 'mtb')).toBe(2);
    expect(count(ids, 'bodyweight-moderate')).toBe(2);
  });

  it('shares the week between MTB and a gym the membership covers', () => {
    const ids = four(['mtb', 'weight-training'], { places: [gym] });
    expect(count(ids, 'mtb')).toBe(2);
    expect(count(ids, 'weight-training')).toBe(2);
  });

  it('counts what is already fixed this week, but not other weeks', () => {
    const ride = (id: string, start: string): PlannedSession => ({
      id,
      profileId: 'p-a',
      activityTypeId: 'mtb',
      start,
      durationMin: 45,
      why: { de: '', en: '' },
      status: 'accepted',
    });
    const fixed = [ride('a', '2026-11-23T18:00'), ride('b', '2026-11-24T18:00')];
    expect(count(four(['mtb', 'jogging'], { places: [], anchors: fixed }), 'mtb')).toBe(0);
    const lastWeek = [ride('a', '2026-11-16T18:00'), ride('b', '2026-11-17T18:00')];
    expect(four(['mtb', 'jogging'], { places: [], anchors: lastWeek })).toEqual(
      four(['mtb', 'jogging'], { places: [] }),
    );
  });

  it('adds nothing of its own while something the person chose waits for its turn', () => {
    const own = ['mtb', 'weight-training', 'yoga', 'hiit', 'table-tennis'];
    expect(four(own, { places: [gym] }).filter((id) => !own.includes(id))).toEqual([]);
  });

  it('is not held up by an activity that has nowhere to happen', () => {
    const ids = four(['mtb', 'swimming-laps', 'weight-training'], { places: [gym] });
    expect(ids).not.toContain('swimming-laps');
    // Jogging joins as the sourced complement to cycling and swimming; no activity fills the week.
    for (const id of ids) expect(count(ids, id)).toBeLessThanOrEqual(2);
  });
});
