import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import type { Aim, PlannedSession } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { weekBars } from './brings.ts';
import { forLine, instrumentOf, type Plays } from './forLine.ts';

const monday = '2026-11-16';
const t = ((key: string, values?: { name?: string }) =>
  [key, values?.name].filter(Boolean).join(' ')) as unknown as TFunction;
const says = (aim: Partial<Aim> | undefined, x: Plays) => {
  const p = {
    ...profile({ hobbies: ['bouldering', 'mtb'], goals: [{ kind: 'sessions', target: 3 }] }),
    ...(aim ? { aim: { id: 'a', since: monday, ...aim } as Aim } : {}),
  };
  const bars = weekBars(p, monday, monday, { logs: [], sessions: [] as PlannedSession[] });
  const line = forLine(p, bars, x, t, 'en');
  return [line?.text, line?.goal, instrumentOf(p, bars, x)];
};
const climb = { kind: 'sport', activityTypeId: 'bouldering' } as const;

describe('what something in the week is for (#384)', () => {
  it('names the part of the goal it brings, with the instrument of the stage', () => {
    expect(says(climb, { activityTypeId: 'bouldering' })).toEqual(['crate.for.goal Bouldering', true, 'drums']);
    expect(says(climb, { activityTypeId: 'weight-training' })).toEqual([
      'crate.for.goal stage.place.strength',
      true,
      'bass',
    ]);
  });

  it('says plainly what is just for the person, a skill or a break', () => {
    expect(says(climb, { activityTypeId: 'mtb' })).toEqual(['crate.for.guest', false, 'synth']);
    expect(says(climb, { skill: true, small: true })).toEqual(['crate.for.skill', false, 'melody']);
    expect(says(climb, { small: true })).toEqual(['crate.for.short', false, 'percussion']);
    expect(says({ kind: 'skill', journeyId: 'push-up' }, { skill: true })).toEqual(['stage.forGoal', true, 'melody']);
  });

  it('says nothing without a goal', () => {
    expect(says(undefined, { activityTypeId: 'mtb' })).toEqual([undefined, undefined, 'drums']);
  });
});
