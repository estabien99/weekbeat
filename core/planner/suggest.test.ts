import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import { newInstrument } from '../game/remix.ts';
import { input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { isHard } from './rides.ts';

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

  it('never tells anyone to try an e-bike, a handbike or a wheelchair, but plans them for people who like them', () => {
    const ids = ['e-bike', 'handbike', 'wheeling'];
    const own = activityCatalogue.filter((a) => ids.includes(a.id));
    expect(own).toHaveLength(3);
    const args = { profile: profile({ hobbies: [] }), logs: [], places: [], memberships: [], today: '2026-12-09' };
    expect(newInstrument({ ...args, catalogue: own })).toBeUndefined();
    for (const id of ids) expect(planned([id])).toContain(id);
  });

  it('takes a match on the ice as a hard session and a round of golf as an easy one', () => {
    const hard = (id: string) => isHard({ activity: activityCatalogue.find((a) => a.id === id)! });
    expect(['ice-hockey', 'padel', 'curling', 'golf'].map(hard)).toEqual([true, true, false, false]);
  });
});
