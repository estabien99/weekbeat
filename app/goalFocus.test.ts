import { describe, expect, it } from 'vitest';
import type { Aim, Profile } from '../core/index.ts';
import { goalFocus } from './goalFocus.ts';

const person = (aim: Partial<Aim> & Pick<Aim, 'kind'>, more: Partial<Profile> = {}) =>
  goalFocus({ aim: { id: 'a', since: '2026-12-01', ...aim }, ...more } as Profile);

describe('goalFocus', () => {
  it('knows the muscle groups of a sport, a skill and a counted exercise', () => {
    expect(person({ kind: 'sport', activityTypeId: 'jogging' })).toContain('calves');
    expect(person({ kind: 'skill', journeyId: 'pull-up' })).toEqual(['upperBack']);
    expect(
      person(
        { kind: 'number', collectId: 'n' },
        { collectGoals: [{ id: 'n', kind: 'number', exerciseId: 'push-up', target: 1000, since: '2026-12-01' }] },
      ),
    ).toEqual(['chest']);
  });

  it('asks for nothing where the goal names nothing or nothing is sourced', () => {
    expect(person({ kind: 'fitter' })).toEqual([]);
    expect(person({ kind: 'skill', journeyId: 'front-split' })).toEqual([]);
    expect(person({ kind: 'sport', activityTypeId: 'archery' })).toEqual([]);
    expect(goalFocus({} as Profile)).toEqual([]);
  });

  it('trains for swimming while the skill is learned in the pool', () => {
    expect(person({ kind: 'skill', journeyId: 'swimming', activityTypeId: 'swimming-laps' })).toContain('upperBack');
  });
});
