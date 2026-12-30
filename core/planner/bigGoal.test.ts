import { describe, expect, it } from 'vitest';
import type { BigGoal, PlannedSession, Profile } from '../model/types.ts';
import { MON, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';

const GOAL: BigGoal = {
  name: 'Zum See',
  activityTypeId: 'cycling',
  distanceKm: 100,
  date: '2027-02-20', // date -d 2027-02-20 +%A → Saturday, 12 weeks after MON
  from: { distanceKm: 40, durationMin: 120 },
  since: '2026-11-20',
};
const WINDOWS = [
  ...([1, 2, 3, 4, 5] as const).map((d) => weekday(d, '17:00', '19:00')),
  weekday(6, '09:00', '15:00'),
  weekday(7, '09:00', '15:00'),
];
const plan = (own: Partial<Profile> = {}, over: object = {}) =>
  planWeek(
    input({
      profiles: [profile({ hobbies: ['cycling'], bigGoal: GOAL, preferredSessionMin: undefined, ...own })],
      programmes: [],
      anchors: [],
      availability: [{ id: 'a', profileId: 'p-a', windows: WINDOWS, busy: [] }],
      ...over,
    }),
  );
const sessions = (own?: Partial<Profile>, over?: object): PlannedSession[] =>
  plan(own, over).proposals.map((p) => p.session);
const efforts = (xs: PlannedSession[]) => xs.flatMap((s) => s.effort ?? []);
const long = (xs: PlannedSession[]) => xs.find((s) => s.effort === 'long');

describe('the week on the way to a big goal', () => {
  it('has one long session on a day with room, one more of the sport, and no more than the goal', () => {
    const week = sessions();
    expect(week).toHaveLength(3);
    expect(long(week)).toMatchObject({ activityTypeId: 'cycling', distanceKm: 43, durationMin: 130 });
    expect(['2026-11-28', '2026-11-29']).toContain(long(week)!.start.slice(0, 10));
    expect(long(week)!.why.de).toContain('deine lange Einheit, 43 km. Zuletzt waren es 40.');
    expect(efforts(week).sort()).toEqual(['brisk', 'long']);
    const other = week.find((s) => s.effort === 'brisk')!;
    expect(other.durationMin).toBeLessThan(long(week)!.durationMin);
    expect(other.why.de).toContain('Flott:');
  });

  it('takes turns between easy and brisk, and has only easy ones for beginners', () => {
    expect(efforts(sessions({ bigGoal: { ...GOAL, date: '2027-02-27' } })).sort()).toEqual(['easy', 'long']);
    expect(efforts(sessions({ level: 'beginner' })).sort()).toEqual(['easy', 'long']);
  });

  it('has at most one brisk session', () => {
    const kinds = efforts(sessions({ goals: [{ kind: 'sessions', target: 5 }] }));
    expect(kinds.filter((k) => k === 'brisk').length).toBeLessThanOrEqual(1);
    expect(kinds.filter((k) => k === 'long')).toHaveLength(1);
  });

  it('works for a sport that is not ticked as a hobby, but not while the person rests it', () => {
    expect(long(sessions({ hobbies: ['yoga'] }))).toBeDefined();
    const off = { activityMix: [{ activityTypeId: 'cycling', amount: 'off' as const }] };
    expect(efforts(sessions({ hobbies: ['yoga', 'cycling'], ...off }))).toEqual([]);
  });

  // #258: 80 km in June, nothing since. The plan built on it as if it had been last week.
  const OLD = { ...GOAL, distanceKm: 120, date: '2027-05-29', from: { distanceKm: 80, durationMin: 240 } };
  const JUNE = { bigGoal: { ...OLD, since: '2026-06-01' } };
  const rode = (day: string, distanceKm: number) => ({
    id: day,
    profileId: 'p-a',
    activityTypeId: 'cycling',
    start: `${day}T10:00`,
    durationMin: distanceKm * 3,
    distanceKm,
    source: 'manual',
  });

  it.each([
    ['no ride at all', []],
    ['a last ride three months ago', [rode('2026-08-22', 30)]],
  ])('asks for the longest distance of late instead of building on an old one: %s', (_, logs) => {
    const p = plan(JUNE, { logs });
    const week = p.proposals.map((x) => x.session);
    expect(long(week)).toBeUndefined();
    expect(week).toHaveLength(3);
    // Nothing brisk after a long time without the sport either.
    expect(efforts(week)).not.toContain('brisk');
    expect(JSON.stringify(week)).not.toContain('Zuletzt');
    expect(p.notes.filter((n) => n.kind === 'long-unknown')).toHaveLength(1);
  });

  it('has its long session back after one outing or a new entry', () => {
    expect(long(sessions(JUNE, { logs: [rode('2026-11-18', 10)] }))).toMatchObject({ distanceKm: 11 });
    const entered = { bigGoal: { ...OLD, from: { distanceKm: 30, durationMin: 90 }, since: MON } };
    expect(long(sessions(entered))!.distanceKm).toBeLessThanOrEqual(33);
    // A first outing in the week itself is its long one: nothing to ask, and none on top.
    const p = plan(JUNE, { logs: [rode('2026-11-24', 20)], notBefore: '2026-11-25T08:00' });
    expect(long(p.proposals.map((x) => x.session))).toBeUndefined();
    expect(p.notes.map((n) => n.kind)).not.toContain('long-unknown');
  });

  it('says why it is much shorter after a quieter time (#288)', () => {
    const logs = [rode('2026-09-20', 80), rode('2026-11-18', 10)];
    expect(long(sessions(JUNE, { logs }))!.why.de).toContain(
      'Früher waren es 80, zuletzt 10. Darum geht es kürzer wieder los.',
    );
    // Years ago explains nothing, and a little less is no change worth a word.
    expect(long(sessions(JUNE, { logs: [rode('2025-09-20', 80), logs[1]!] }))!.why.de).toContain(
      'Zuletzt waren es 10.',
    );
    expect(long(sessions(JUNE, { logs: [rode('2026-09-20', 12), logs[1]!] }))!.why.de).toContain(
      'Zuletzt waren es 10.',
    );
  });

  it('does not ask while there is no long session to plan anyway', () => {
    const kinds = (own: Partial<Profile>) => plan({ ...JUNE, ...own }).notes.map((n) => n.kind);
    expect(kinds({ otherWeeks: [{ week: MON, lighter: true, days: [] }] })).not.toContain('long-unknown');
    expect(kinds({ bigGoal: { ...JUNE.bigGoal, date: '2026-11-28' } })).not.toContain('long-unknown');
  });

  it('goes as far as the free time does and says so', () => {
    const windows = WINDOWS.slice(0, 5);
    const p = plan({}, { availability: [{ id: 'a', profileId: 'p-a', windows, busy: [] }] });
    expect(long(p.proposals.map((x) => x.session))).toMatchObject({ durationMin: 120, distanceKm: 40 });
    expect(p.notes.find((n) => n.kind === 'long-short')!.text.de).toContain('40 von 43 km');
    const none = plan(
      {},
      { availability: [{ id: 'a', profileId: 'p-a', windows: [weekday(1, '17:00', '17:45')], busy: [] }] },
    );
    expect(long(none.proposals.map((x) => x.session))).toBeUndefined();
    expect(none.notes.find((n) => n.kind === 'long-short')!.text.de).toContain('fehlt diese Woche');
  });

  it('asks for one long session only, whether it is planned, done or let go', () => {
    const first = long(sessions())!;
    for (const status of ['accepted', 'done', 'skipped'] as const)
      expect(long(sessions({}, { anchors: [{ ...first, status }] }))).toBeUndefined();
    const log = { id: 'l', profileId: 'p-a', activityTypeId: 'cycling', start: `${MON}T17:00`, source: 'manual' };
    expect(long(sessions({}, { logs: [{ ...log, durationMin: 125, distanceKm: 42 }] }))).toBeUndefined();
  });

  it('leaves it out in a quieter week, in a pause and once the weekly goal is reached', () => {
    expect(efforts(sessions({ otherWeeks: [{ week: MON, lighter: true, days: [] }] }))).not.toContain('long');
    expect(sessions({ pausedUntil: '2026-12-31' })).toEqual([]);
    const done = [1, 2, 3].map((n) => ({
      id: `l${n}`,
      profileId: 'p-a',
      activityTypeId: 'yoga',
      start: `2026-11-2${2 + n}T07:00`,
      durationMin: 30,
      source: 'manual',
    }));
    expect(sessions({}, { logs: done })).toEqual([]);
  });

  it('plans it next to goals that say nothing about the sport', () => {
    const goals = [{ kind: 'sessions' as const, target: 1, categories: ['mobility' as const] }];
    expect(long(sessions({ hobbies: ['yoga'], goals }))).toBeDefined();
  });

  it('gets shorter before the day', () => {
    const week = sessions({ bigGoal: { ...GOAL, date: '2026-12-05' } });
    expect(long(week)).toMatchObject({ distanceKm: 23.5 });
    expect(long(week)!.why.de).toContain('dein großer Tag ist nah');
  });

  it('puts the day itself into its week, with nothing long before it', () => {
    const week = sessions({ bigGoal: { ...GOAL, date: '2026-11-28' } });
    expect(week).toHaveLength(3);
    expect(week.find((s) => s.start === '2026-11-28T09:00')).toMatchObject({
      distanceKm: 100,
      durationMin: 300,
      why: { de: 'Dein großes Ziel: Zum See.' },
    });
    expect(long(week)).toBeUndefined();
  });

  it('is over the day after', () => {
    const own = { bigGoal: { ...GOAL, date: '2026-11-25' } };
    const week = sessions({ bigGoal: { ...GOAL, date: '2026-11-20' } });
    // Back to a normal week: the same kinds and lengths as without a big goal.
    expect(week).toEqual(sessions({ bigGoal: undefined }));
    const after = sessions(own, { notBefore: '2026-11-26T08:00' });
    for (const s of [...week, ...after]) expect(s.why.de).not.toContain('große');
  });

  it('stays the long session when it moves, and the short alternative is none', () => {
    const session = { ...long(sessions())!, status: 'accepted' as const };
    const offers = replan(
      input({
        profiles: [profile({ hobbies: ['cycling', 'yoga'], bigGoal: GOAL })],
        programmes: [],
        anchors: [session],
        availability: [{ id: 'a', profileId: 'p-a', windows: WINDOWS, busy: [] }],
      }),
      { sessionId: session.id, notBefore: `${MON}T08:00` },
    );
    expect(offers[0]).toMatchObject({ kind: 'new-slot', session: { effort: 'long', distanceKm: 43 } });
    expect(offers.find((o) => o.kind === 'fallback')).not.toHaveProperty('session.effort');
  });
});
