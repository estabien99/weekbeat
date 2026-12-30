import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../model/types.ts';
import { input, profile, saturdayMtb } from './fixtures.ts';
import { FALLBACK_MIN, LAST_RESORT_MIN, otherDays, replan, rightNow, type ReplanRequest } from './replan.ts';

const monday: PlannedSession = {
  id: 's-mon',
  profileId: 'p-a',
  activityTypeId: 'bodyweight-vigorous',
  placeId: 'gym',
  programmeId: 'prog-fl',
  start: '2026-11-23T18:15',
  durationMin: 30,
  why: { de: '', en: '' },
  status: 'missed',
};
const week = (over = {}) => input({ anchors: [saturdayMtb, monday], ...over });

describe('replan', () => {
  it('offers new slots at the same place, a short home session and letting it go; changes nothing', () => {
    const before = week();
    const snapshot = structuredClone(before);
    const offers = replan(before, { sessionId: 's-mon', notBefore: '2026-11-24T08:00' });
    expect(offers.map((o) => o.kind)).toEqual(['new-slot', 'new-slot', 'new-slot', 'fallback', 'skip']);
    const slots = offers.flatMap((o) => (o.kind === 'new-slot' ? [o.session] : []));
    expect(slots.map((s) => s.start)).toEqual(['2026-11-24T18:15', '2026-11-25T18:15', '2026-11-26T18:15']);
    expect(slots.every((s) => s.placeId === 'gym' && s.status === 'proposed' && s.durationMin === 30)).toBe(true);
    const fallback = offers.find((o) => o.kind === 'fallback')!;
    expect(fallback.kind === 'fallback' && fallback.session).toMatchObject({
      activityTypeId: 'bodyweight-vigorous',
      placeId: 'home',
      durationMin: FALLBACK_MIN,
      start: '2026-11-24T18:00',
    });
    expect(fallback.kind === 'fallback' && fallback.session.why.de).toBe(
      'Kurze Alternative: Körpergewichtstraining, intensiv, 20 Min. zu Hause am Dienstag.',
    );
    expect(offers.every((o) => o.replaces === 's-mon')).toBe(true);
    expect(before).toEqual(snapshot);
    expect(replan(week(), { sessionId: 's-mon', notBefore: '2026-11-24T08:00' })).toEqual(offers);
  });

  it('never offers the session’s own slot as a new time', () => {
    const accepted = { ...monday, status: 'accepted' as const };
    const offers = replan(week({ anchors: [saturdayMtb, accepted] }), {
      sessionId: 's-mon',
      notBefore: '2026-11-23T08:00',
    });
    const slots = offers.flatMap((o) => (o.kind === 'new-slot' ? [o.session.start] : []));
    expect(slots).not.toContain(monday.start);
    expect(slots[0]).toBe('2026-11-24T18:15');
  });

  it('respects the earliest start and the number of slots asked for', () => {
    const one = replan(week(), { sessionId: 's-mon', notBefore: '2026-11-24T08:00', maxSlots: 1 });
    expect(one.filter((o) => o.kind === 'new-slot')).toHaveLength(1);
    // Friday 19:00: the gym is closed on Saturday, and the MTB ride takes that day at home too.
    const late = replan(week(), { sessionId: 's-mon', notBefore: '2026-11-27T19:00' });
    // Ten minutes are always left, here the same evening (#230).
    expect(late.map((o) => o.kind)).toEqual(['fallback', 'skip']);
    expect(late[0]!.kind === 'fallback' && late[0]!.session).toMatchObject({
      start: '2026-11-27T19:00',
      durationMin: LAST_RESORT_MIN,
      status: 'proposed',
    });
    // Without the ride the short session at home fits.
    const free = replan(week({ anchors: [monday] }), { sessionId: 's-mon', notBefore: '2026-11-27T19:00' });
    expect(free.map((o) => o.kind)).toEqual(['fallback', 'skip']);
    expect(free[0]!.kind === 'fallback' && free[0]!.session.start.slice(0, 10)).toBe('2026-11-28');
  });

  it('falls back to one of the person’s own options when the activity needs no home', () => {
    const offers = replan(input(), { sessionId: 's-mtb', notBefore: '2026-11-28T08:00' });
    const fallback = offers.find((o) => o.kind === 'fallback');
    expect(fallback?.kind === 'fallback' && fallback.session.activityTypeId).toBe('bodyweight-vigorous');
    // Saturday's window is the only one left, and its own slot is not a new time.
    expect(offers.some((o) => o.kind === 'new-slot')).toBe(false);
  });

  it('finds the ten minutes around appointments, the next morning when it is late, and not on a rest day', () => {
    const at = (over: object, notBefore: string) => {
      const [first] = replan(week(over), { sessionId: 's-mon', notBefore });
      return first!.kind === 'fallback' ? first!.session.start : first!.kind;
    };
    const busy = [{ start: '2026-11-27T19:00', end: '2026-11-27T20:05' }];
    const { availability } = input();
    expect(at({ availability: availability.map((a) => ({ ...a, busy })) }, '2026-11-27T19:05')).toBe(
      '2026-11-27T20:15',
    );
    expect(at({}, '2026-11-27T21:40')).toBe('2026-11-28T08:00');
    expect(at({ profiles: [profile({ restDays: ['2026-11-27'] })] }, '2026-11-27T19:00')).toBe('2026-11-28T08:00');
    // Someone who only does things outdoors gets them at home.
    const rider = { profiles: [profile({ hobbies: ['mtb'] })], programmes: [], anchors: [saturdayMtb] };
    const [ride] = replan(input(rider), { sessionId: 's-mtb', notBefore: '2026-11-29T21:00' });
    expect(ride?.kind === 'fallback' && ride.session.activityTypeId).not.toBe('mtb');
    const bare = { ...input(rider), rules: [], exercises: [] };
    const [home] = replan(bare, { sessionId: 's-mtb', notBefore: '2026-11-29T21:00' });
    expect(home).toMatchObject({ kind: 'fallback', session: { activityTypeId: 'bodyweight-moderate' } });
    // The week is over: nothing left to offer in it.
    expect(at({}, '2026-11-29T21:40')).toBe('skip');
  });

  it('has a short run or walk from the front door before anything at home (#288)', () => {
    const run = {
      ...monday,
      activityTypeId: 'jogging',
      placeId: undefined,
      programmeId: undefined,
      status: 'accepted',
    };
    const runner = (over: object = {}) =>
      input({
        profiles: [profile({ hobbies: ['yoga', 'jogging'] })],
        programmes: [],
        anchors: [run as never],
        ...over,
      });
    const short = (raw: ReturnType<typeof runner>, notBefore: string) => {
      const o = replan(raw, { sessionId: 's-mon', notBefore }).find((x) => x.kind === 'fallback');
      return o?.kind === 'fallback' ? o.session : undefined;
    };
    const twenty = short(runner(), '2026-11-23T08:00')!;
    expect(twenty).toMatchObject({ activityTypeId: 'jogging', durationMin: FALLBACK_MIN });
    expect(twenty.why.de).toContain('20 Min. vor der Haustür');
    const ten = short(runner(), '2026-11-29T18:00')!;
    expect(ten).toMatchObject({ activityTypeId: 'jogging', durationMin: LAST_RESORT_MIN });
    expect(ten.why.de).toContain('vor der Haustür');
    // Not in a thunderstorm.
    const storm = ['2026-11-28', '2026-11-29'].map((date) => ({ date, condition: 'thunderstorm' }));
    expect(short(runner({ weather: storm }), '2026-11-29T18:00')!.activityTypeId).toBe('yoga');
    // A ride does not get shorter than a walk they like anyway.
    const rider = runner({ profiles: [profile({ hobbies: ['mtb', 'brisk-walking'] })], anchors: [saturdayMtb] });
    const walk = replan(
      { ...rider, rules: [], exercises: [] },
      { sessionId: 's-mtb', notBefore: '2026-11-29T18:00' },
    )[0];
    expect(walk).toMatchObject({ kind: 'fallback', session: { activityTypeId: 'brisk-walking' } });
  });

  it('offers no ten minutes today for a session of a coming week (#236)', () => {
    // Friday before the planned week: what is planned for that Friday is not part of this week's input.
    const rider = { profiles: [profile({ hobbies: ['mtb'] })], programmes: [], anchors: [saturdayMtb] };
    const offers = replan({ ...input(rider), availability: [] }, { sessionId: 's-mtb', notBefore: '2026-11-20T17:00' });
    expect(offers.map((o) => o.kind)).toEqual(['skip']);
  });

  it('only offers to let it go while paused or when nothing fits', () => {
    const paused = replan(week({ profiles: [profile({ pausedUntil: '2026-11-30' })] }), {
      sessionId: 's-mon',
      notBefore: '2026-11-24T08:00',
    });
    expect(paused.map((o) => o.kind)).toEqual(['skip']);
    const held = replan(week({ profiles: [profile({ health: { checkedOn: '2026-11-20', flagged: true } })] }), {
      sessionId: 's-mon',
      notBefore: '2026-11-24T08:00',
    });
    expect(held.map((o) => o.kind)).toEqual(['skip']);
    const unknown = replan(week({ anchors: [{ ...monday, activityTypeId: 'not-in-catalogue' }] }), {
      sessionId: 's-mon',
      notBefore: '2026-11-24T08:00',
    });
    expect(unknown.map((o) => o.kind)).toEqual(['skip']);
  });

  it('refuses sessions that are not in the plan', () => {
    expect(() => replan(week(), { sessionId: 'nope', notBefore: '2026-11-24T08:00' })).toThrow(/not in the plan/);
  });
});

describe('other days (#286)', () => {
  const run: PlannedSession = {
    id: 'run',
    profileId: 'p-a',
    activityTypeId: 'jogging',
    start: '2026-11-24T18:00',
    durationMin: 30,
    why: { de: '', en: '' },
    status: 'accepted',
  };
  const req: ReplanRequest = { sessionId: 'run', notBefore: '2026-11-24T10:02' };
  const ask = (over: object = {}, own: object = {}, r = req) =>
    otherDays(
      input({ anchors: [run], programmes: [], profiles: [profile({ hobbies: ['jogging'], ...own })], ...over }),
      r,
    ).map((o) => o.session.start);
  const none = [{ id: 'av', profileId: 'p-a', windows: [], busy: [] }];

  it('gives every day left a slot, whatever the usual times are', () => {
    expect(ask({ availability: none })).toEqual([
      '2026-11-24T10:15', // the evening is where it was
      '2026-11-25T18:00',
      '2026-11-26T18:00',
      '2026-11-27T18:00',
      '2026-11-28T18:00',
      '2026-11-29T18:00',
    ]);
  });

  it('together with the first offers covers each day once, usual times first', () => {
    const i = input({ anchors: [run], programmes: [], profiles: [profile({ hobbies: ['jogging'] })] });
    const first = replan(i, req).flatMap((o) => (o.kind === 'new-slot' ? [o.session.start] : []));
    const all = [...first, ...otherDays(i, req).map((o) => o.session.start)];
    expect(all.map((s) => s.slice(0, 10)).sort()).toEqual([24, 25, 26, 27, 28, 29].map((d) => `2026-11-${d}`));
    expect(all).toContain('2026-11-28T09:00');
    expect(all).toContain('2026-11-29T18:00');
  });

  it('goes around calendar entries, and leaves rest days and a pause alone', () => {
    const busy = [{ start: '2026-11-25T17:00', end: '2026-11-25T23:00', source: 'ical' }];
    expect(ask({ availability: [{ ...none[0], busy }] })).toContain('2026-11-25T08:00');
    const rest = ask({ availability: none }, { restDays: ['2026-11-26'] });
    expect(rest.some((s) => s.startsWith('2026-11-26'))).toBe(false);
    expect(ask({ availability: none }, { pausedUntil: '2026-11-30' })).toEqual([]);
  });

  it('allows a second session on a day, and has nothing for an unknown one', () => {
    expect(ask({ availability: none, anchors: [run, saturdayMtb] })).toContain('2026-11-28T18:00');
    expect(ask({}, {}, { ...req, sessionId: 'gone' })).toEqual([]);
  });

  it('brings a session of a coming week forward into this one', () => {
    const next = { ...run, start: '2026-12-02T18:00' };
    const days = ask({ anchors: [next], availability: none }, {}, { ...req, maxSlots: 0 });
    expect(days.map((s) => s.slice(8, 10))).toEqual(['24', '25', '26', '27', '28', '29']);
    // With usual times those come first, and none is left out.
    const usual = ask({ anchors: [next] }, {}, { ...req, maxSlots: 0 });
    expect(usual).toHaveLength(6);
    expect(usual).toContain('2026-11-28T09:00');
  });

  describe('right now', () => {
    const now = (s: Partial<PlannedSession>, notBefore = req.notBefore, over: object = {}, own: object = {}) =>
      rightNow(
        input({
          anchors: [{ ...run, ...s }],
          programmes: [],
          availability: none,
          profiles: [profile({ hobbies: ['jogging'], ...own })],
          ...over,
        }),
        { sessionId: 'run', notBefore },
      )?.session;

    it('starts a session of a later day this minute, also one of next week, also late in the evening', () => {
      const friday = now({ start: '2026-11-27T18:00' });
      expect(friday).toMatchObject({ start: '2026-11-24T10:02', durationMin: 30 });
      expect(friday?.why.de).toBe('Vorgezogen, geplant war Freitag.');
      expect(now({ start: '2026-12-02T18:00' })?.why.de).toBe('Vorgezogen, geplant war Mittwoch.');
      expect(now({ start: '2026-11-27T18:00' }, '2026-11-24T23:50')?.start).toBe('2026-11-24T23:50');
      expect(now({ start: '2026-12-02T18:00' }, '2026-11-29T23:50')?.start).toBe('2026-11-29T23:50');
    });

    it('counts the way there', () => {
      const lift = { start: '2026-11-27T18:00', activityTypeId: 'weight-training', placeId: 'gym' };
      expect(now(lift)).toMatchObject({ start: '2026-11-24T10:17', placeId: 'gym' });
    });

    it('is not for a session of today, in a pause, or one that is not there', () => {
      expect(now({})).toBeUndefined();
      expect(now({ start: '2026-11-27T18:00' }, undefined, {}, { pausedUntil: '2026-11-24' })).toBeUndefined();
      expect(now({ id: 'other', start: '2026-11-27T18:00' })).toBeUndefined();
    });
  });
});
