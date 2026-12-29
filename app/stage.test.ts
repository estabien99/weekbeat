import { describe, expect, it } from 'vitest';
import { INSTRUMENTS, type GoalProgress, type Instrument, type TrackNote } from '../core/index.ts';
import type { Pad } from './mixer.ts';
import { meterOf, stageOf } from './stage.ts';

const note = (instrument: Instrument, day: number): TrackNote => ({
  id: `${instrument}${day}`,
  profileId: 'p-a',
  day,
  instrument,
  done: true,
  kind: 'session',
});
const ride: Pad = { id: 'sport:mtb', row: 'does', place: 'bass', kind: 'sport', done: 1, planned: 0 };
const mini: Pad = { id: 'mini', row: 'does', place: 'percussion', kind: 'mini', days: 0 };
const skill: Pad = { id: 'skill', row: 'grows', place: 'percussion', kind: 'skill', name: { de: '', en: '' }, of: 3 };
const learn: Pad = { id: 'learn', row: 'grows', place: 'percussion', kind: 'learn' };
const at = (place: Instrument, pads: Pad[], notes: TrackNote[] = []) => {
  const spot = stageOf({ pads }, notes).find((s) => s.place === place)!;
  return { ids: spot.pads.map((p) => p.id), days: spot.days };
};

describe('the stage on "Entdecken"', () => {
  it('always has the same five places, with the days they play on', () => {
    expect(stageOf({ pads: [] }, []).map((s) => s.place)).toEqual([...INSTRUMENTS]);
    expect(at('bass', [ride], [note('bass', 0), note('bass', 5), note('bass', 5)])).toEqual({
      ids: ['sport:mtb'],
      days: [0, 5],
    });
    expect(at('drums', [ride])).toEqual({ ids: [], days: [] });
  });

  it('leaves the short breaks free until there is one, or something that lives from them', () => {
    expect(at('percussion', [mini, learn]).ids).toEqual([]);
    expect(at('percussion', [mini, learn], [note('percussion', 2)]).ids).toEqual(['mini']);
    expect(at('percussion', [mini, skill]).ids).toEqual(['skill', 'mini']);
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
