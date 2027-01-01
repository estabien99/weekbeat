import { describe, expect, it } from 'vitest';
import { OWN_WHY } from '../model/sessions.ts';
import type { LoggedActivity, PlannedSession, Profile } from '../model/types.ts';
import { fitIn, type FitOffer } from './fitIn.ts';
import { input, profile } from './fixtures.ts';
import type { PlanInput } from './types.ts';

// Monday 23 to Sunday 29 November 2026; it is Wednesday evening.
const NOW = '2026-11-25T20:00';
const TUE = '2026-11-24T18:00';
const THU = '2026-11-26T18:00';
const FRI = '2026-11-27T18:00';
const SAT = '2026-11-28T09:00';
const plan = (id: string, activityTypeId: string, start: string, over: Partial<PlannedSession> = {}) => ({
  id,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'accepted' as const,
  ...over,
});
const added = (start = '2026-11-26T19:00', over: Partial<PlannedSession> = {}) =>
  plan('new', 'bouldering', start, { why: OWN_WHY, ...over });
const log = (id: string, activityTypeId: string, start: string, over: Partial<LoggedActivity> = {}) => ({
  id,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin: 45,
  source: 'manual',
  ...over,
});
const fit = (anchors: PlannedSession[], over: Partial<PlanInput> = {}, who: Partial<Profile> = {}, id = 'new') =>
  fitIn(input({ profiles: [profile(who)], programmes: [], anchors, ...over }), {
    profileId: 'p-a',
    addedId: id,
    now: NOW,
  })!;
const say = (o: FitOffer) =>
  o.kind === 'instead' ? `${o.session.id} ${o.reason}` : `${o.kind} ${o.session.id} ${o.to.start.slice(0, 10)}`;

describe('something spontaneous comes on top (#381)', () => {
  it('asks nothing while the week has room', () => {
    const r = fit([plan('fri', 'yoga', FRI), added()]);
    expect([r.offers, r.suggest, r.sessions, r.goal]).toEqual([[], false, 2, 3]);
  });

  it('above the weekly goal, lets the session of that day go first, then offers others and another day', () => {
    const r = fit([plan('tue', 'yoga', TUE), plan('thu', 'yoga', THU), plan('sat', 'mtb', SAT), added()]);
    expect(r.offers.map(say)).toEqual(['thu day', 'sat goal', 'move thu 2026-11-27']);
    expect([r.suggest, r.sessions]).toEqual([true, 4]);
  });

  it('lets the same sport of a later day go, as it was only moved forward', () => {
    const r = fit([plan('tue', 'yoga', TUE), plan('fri', 'yoga', FRI), plan('sat', 'bouldering', SAT), added()]);
    expect(say(r.offers[0]!)).toBe('sat same');
  });

  it('swaps when the same sport was planned later and that day is taken', () => {
    const r = fit([plan('tue', 'yoga', TUE), plan('thu', 'yoga', THU), plan('sat', 'bouldering', SAT), added()]);
    expect(say(r.offers[0]!)).toBe('swap thu 2026-11-28');
    expect(r.offers[0]).toMatchObject({ drops: { id: 'sat' } });
  });

  it('never touches dates, shared, fixed or long sessions, or what is over', () => {
    const r = fit([
      plan('tue', 'yoga', TUE),
      plan('class', 'yoga', THU, { booking: {} }),
      plan('both', 'yoga', FRI, { withProfileIds: ['p-b'] }),
      plan('fixed:1:2026-11-28', 'yoga', SAT),
      plan('long', 'mtb', '2026-11-29T09:00', { effort: 'long' }),
      added(),
    ]);
    expect(r.offers).toEqual([]);
  });

  it('something much shorter does not stand in for a planned session', () => {
    const r = fit([
      plan('tue', 'yoga', TUE),
      plan('fri', 'yoga', FRI),
      plan('sat', 'mtb', SAT, { durationMin: 120 }),
      added(undefined, { durationMin: 20 }),
    ]);
    expect(r.offers.filter((o) => o.kind === 'instead')).toEqual([]);
  });

  it('moves the only endurance of "get fitter" instead of dropping it', () => {
    const aim = { id: 'a', kind: 'fitter' as const, since: '2026-11-01' };
    const r = fit(
      [plan('tue', 'weight-training', TUE), plan('thu', 'brisk-walking', THU), added()],
      {},
      {
        goals: [{ kind: 'sessions', target: 2 }],
        aim,
      },
    );
    expect(r.offers.map(say)).toEqual(['move thu 2026-11-28']);
  });

  it('offers a session of the goal’s own sport last and never suggests it', () => {
    const aim = { id: 'a', kind: 'sport' as const, activityTypeId: 'jogging', since: '2026-11-01' };
    const week = [plan('tue', 'jogging', TUE), plan('fri', 'jogging', FRI), added()];
    const goals: Profile['goals'] = [{ kind: 'sessions', target: 2 }];
    const ask = (anchors: PlannedSession[]) =>
      fitIn(input({ profiles: [profile({ goals, aim })], programmes: [], anchors }), {
        profileId: 'p-a',
        addedId: 'new',
        now: NOW,
        helps: (s) => s.activityTypeId === 'jogging',
      })!;
    expect(ask(week).suggest).toBe(false);
    expect(ask(week).offers.every((o) => o.kind !== 'instead' || o.costs)).toBe(true);
  });

  it('counts a log and the recording merged into it once', () => {
    const logs = [
      log('new', 'bouldering', '2026-11-25T18:00'),
      log('watch', 'bouldering', '2026-11-25T18:02', { source: 'garmin', mergedIntoId: 'new' }),
    ];
    const r = fit([plan('tue', 'yoga', TUE), plan('fri', 'yoga', FRI), plan('sat', 'mtb', SAT)], { logs });
    expect(r.sessions).toBe(4);
    expect(r.offers.map(say)).toEqual(['fri goal', 'sat goal']);
  });

  it('asks nothing about what happens every week on that day', () => {
    const logs = ['2026-11-12T18:00', '2026-11-19T18:00'].map((s, i) => log(`l${i}`, 'bouldering', s));
    const week = [plan('tue', 'yoga', TUE), plan('fri', 'yoga', FRI), plan('sat', 'mtb', SAT), added()];
    expect(fit(week, { logs }).usual).toBe(true);
    expect(fit(week, { logs: logs.slice(1) }).usual).toBe(false);
  });

  it('knows nothing about a session that is gone', () => {
    expect(fit([], {}, {}, 'gone')).toBeUndefined();
  });
});
