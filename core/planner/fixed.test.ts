import { describe, expect, it } from 'vitest';
import type { FixedDate, PlannedSession } from '../model/types.ts';
import { MON, input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';

const TRAINING: FixedDate = { id: 'f1', activityTypeId: 'handball', day: 2, time: '19:00', durationMin: 90 };
const TUE = '2026-11-24'; // date -d 2026-11-24 +%A → Tuesday
const ALL_WEEK = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({ day, from: '17:00', to: '20:00' }));
const planned = (
  over: object = {},
  own: object = {},
  fixedDates = [TRAINING],
  busy: { start: string; end: string }[] = [],
) =>
  planWeek(
    input({
      profiles: [profile({ hobbies: ['yoga'], goals: [{ kind: 'sessions', target: 3 }], fixedDates, ...own })],
      programmes: [],
      anchors: [],
      availability: [
        { id: 'a', profileId: 'p-a', windows: ALL_WEEK, busy: busy.map((b) => ({ ...b, source: 'ical' })) },
      ],
      ...over,
    }),
  ).proposals.map((p) => p.session);
const fixed = (sessions: PlannedSession[]) => sessions.filter((s) => s.id.startsWith('fixed:'));

describe('fixed dates', () => {
  it('says who is there every time', () => {
    const [session] = fixed(planned({}, {}, [{ ...TRAINING, with: 'Alex' }]));
    expect(session!.meet).toEqual({ with: 'Alex' });
    expect(fixed(planned())[0]).not.toHaveProperty('meet');
  });

  it('come first, count toward the goal, and keep their day for themselves', () => {
    const sessions = planned();
    expect(fixed(sessions)).toEqual([
      {
        id: `fixed:f1:${TUE}`,
        profileId: 'p-a',
        activityTypeId: 'handball',
        start: `${TUE}T19:00`,
        durationMin: 90,
        why: { de: 'Dein fester Termin.', en: 'Your fixed date.' },
        status: 'proposed',
      },
    ]);
    expect(sessions).toHaveLength(3);
    expect(sessions.filter((s) => s.start.startsWith(TUE))).toHaveLength(1);
  });

  it('are there even beyond the goal and outside the free times, because they are the person’s own', () => {
    const two = [TRAINING, { ...TRAINING, id: 'f2', day: 5 as const, time: '21:30' }];
    const sessions = planned({}, { goals: [{ kind: 'sessions', target: 1 }] }, two);
    expect(sessions.map((s) => s.id)).toEqual([`fixed:f1:${TUE}`, 'fixed:f2:2026-11-27']);
  });

  it('are not proposed again once answered, whatever became of them', () => {
    const [session] = fixed(planned());
    for (const status of ['accepted', 'done', 'moved', 'skipped', 'missed'] as const)
      expect(fixed(planned({ anchors: [{ ...session!, status }] }))).toEqual([]);
    // Last week's answer says nothing about this week.
    const before = { ...session!, id: 'fixed:f1:2026-11-17', start: '2026-11-17T19:00', status: 'skipped' as const };
    expect(fixed(planned({ anchors: [before] }))).toHaveLength(1);
  });

  it('stay away in a pause, on a rest day, when they are over, and during a trip', () => {
    expect(fixed(planned({}, { pausedUntil: TUE }))).toEqual([]);
    expect(fixed(planned({}, { restDays: [TUE] }))).toEqual([]);
    expect(fixed(planned({ notBefore: `${TUE}T19:30` }))).toEqual([]);
    expect(fixed(planned({}, {}, [TRAINING], [{ start: `${MON}T08:00`, end: '2026-11-25T18:00' }]))).toEqual([]);
    // The training itself in the calendar is no reason against it.
    expect(fixed(planned({}, {}, [TRAINING], [{ start: `${TUE}T18:30`, end: `${TUE}T21:00` }]))).toHaveLength(1);
    const health = { checkedOn: MON, flagged: true };
    expect(planned({}, { health })).toEqual([]);
  });
});
