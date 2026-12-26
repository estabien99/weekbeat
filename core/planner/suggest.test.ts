import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import { newInstrument } from '../game/remix.ts';
import { input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';

const MANY = activityCatalogue.filter((a) => a.suggest).map((a) => a.id);
const planned = (hobbies: string[], pathFocus = false) =>
  planWeek(
    input({
      programmes: [],
      profiles: [profile({ hobbies, preferredSessionMin: 45 })],
      ...(pathFocus
        ? {
            pathFocus: [
              {
                profileId: 'p-a',
                pathName: { de: 'x', en: 'x' },
                step: 1,
                steps: 2,
                categories: ['hiit', 'endurance'],
                days: 3,
              },
            ],
          }
        : {}),
    }),
  ).proposals.map((s) => s.session.activityTypeId);

describe('how freely an activity is proposed (#213)', () => {
  it('proposes boxing to someone who likes it', () => {
    expect(planned(['boxing'])).toContain('boxing');
  });

  it('leaves the wider catalogue out for everyone else, paths included', () => {
    expect(planned(['mtb']).filter((id) => MANY.includes(id))).toEqual([]);
    expect(planned(['mtb'], true).filter((id) => MANY.includes(id))).toEqual([]);
  });

  it('never proposes a trek or a match by itself, even when it is among the hobbies', () => {
    const ids = planned(['trekking', 'tennis', 'alpine-skiing', 'jogging']);
    expect(ids).toContain('jogging');
    for (const id of ['trekking', 'tennis', 'alpine-skiing']) expect(ids).not.toContain(id);
  });

  it('does not offer them as something new to try either', () => {
    const only = activityCatalogue.filter((a) => a.suggest === 'never');
    const args = { profile: profile({ hobbies: [] }), logs: [], places: [], memberships: [], today: '2026-12-09' };
    expect(newInstrument({ ...args, catalogue: only })).toBeUndefined();
  });
});
