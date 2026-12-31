import { describe, expect, it } from 'vitest';
import type { GoalProgress } from '../core/index.ts';
import type { Pad } from './mixer.ts';
import { ROLES, freshSports, meterOf, stageOf, type Role } from './stage.ts';

const ride: Pad = { id: 'sport:mtb', row: 'does', kind: 'sport', done: 1, planned: 0, activityIds: ['mtb'] };
const mini: Pad = { id: 'mini', row: 'does', kind: 'mini', days: 0 };
const skill: Pad = { id: 'skill', row: 'grows', kind: 'skill', name: { de: '', en: '' }, of: 3 };
const learn: Pad = { id: 'learn', row: 'grows', kind: 'learn' };
const breaks = { id: 'breaks', row: 'grows', kind: 'rhythm', name: { de: '', en: '' } } as Pad;
const at = (place: Role, pads: Pad[], fresh?: (id: string) => boolean) =>
  stageOf({ pads }, fresh)
    .find((s) => s.place === place)!
    .pads.map((p) => p.id);

describe('the stage on "Entdecken"', () => {
  it('always has the same five places, by the kind of activity', () => {
    expect(stageOf({ pads: [] }).map((s) => s.place)).toEqual([...ROLES]);
    expect(at('big', [ride, skill])).toEqual(['sport:mtb']);
    expect(at('goal', [ride, skill, learn])).toEqual(['skill']);
    expect(at('small', [ride])).toEqual([]);
  });

  it('leaves the short ones free until there is one, or something that lives from them', () => {
    expect(at('small', [mini, learn])).toEqual([]);
    expect(at('small', [{ ...mini, days: 1 } as Pad])).toEqual(['mini']);
    expect(at('small', [mini, skill])).toEqual(['mini']);
    expect(at('small', [mini, breaks])).toEqual(['mini', 'breaks']);
  });

  it('shows a sport as new for four weeks after the first time, but not to someone who just starts', () => {
    const log = (activityTypeId: string, start: string, profileId = 'p') => ({ activityTypeId, start, profileId });
    const old = log('mtb', '2026-09-01T18:00');
    const now = log('climbing', '2026-11-10T18:00');
    const fresh = freshSports([old, now, log('yoga', '2026-09-10T18:00', 'q')], 'p', '2026-11-18');
    expect(['mtb', 'climbing', 'yoga'].map(fresh)).toEqual([false, true, true]);
    expect(freshSports([now], 'p', '2026-11-18')('climbing')).toBe(false);
    expect(at('new', [ride], (id) => id === 'mtb')).toEqual(['sport:mtb']);
    expect(at('big', [ride], (id) => id === 'mtb')).toEqual([]);
  });
});

describe('how far a goal is', () => {
  const goal = (kind: 'sessions' | 'minutes', target: number, done: number, paused = false): Pad => ({
    id: 'goal:0',
    row: 'goals',
    kind: 'goal',
    progress: { goal: { kind, target }, done, reached: done >= target } as GoalProgress,
    several: false,
    paused,
  });
  it('has a lamp for each session and a bar for more, never beyond the goal', () => {
    expect(meterOf(goal('sessions', 4, 1))).toEqual({ kind: 'lamps', on: 1, of: 4 });
    expect(meterOf(goal('sessions', 3, 5))).toEqual({ kind: 'lamps', on: 3, of: 3 });
    expect(meterOf(goal('sessions', 9, 2))).toEqual({ kind: 'bar', done: 2, of: 9 });
    expect(meterOf(goal('minutes', 150, 200))).toEqual({ kind: 'bar', done: 150, of: 150 });
  });
  it('shows nothing while the plan rests', () => {
    expect(meterOf(goal('sessions', 4, 1, true))).toBeUndefined();
    expect(meterOf(ride)).toBeUndefined();
  });
});
