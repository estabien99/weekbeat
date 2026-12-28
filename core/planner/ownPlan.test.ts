import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { OWN_DAY, OWN_PLAN } from '../model/programmes.ts';
import type { PlannedSession, Programme } from '../model/types.ts';
import { MON, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';

const day = (name: string, over: object = {}) => ({
  name,
  activityTypeId: 'bodyweight-vigorous',
  durationMin: 40,
  equipment: [],
  ...over,
});
const own = (over: Partial<Programme> = {}): Programme => ({
  id: 'own-1',
  profileId: 'p-a',
  name: 'Mein Plan',
  connectorId: OWN_PLAN,
  daysPerWeek: 2,
  typicalSessions: [day('A', { exerciseIds: ['push-up', 'gone'], note: '4 × 6' }), day('B'), day('C')],
  ...over,
});
const plan = (programme: Programme, over: object = {}, goal = 3) =>
  planWeek(
    input({
      profiles: [profile({ hobbies: ['yoga'], goals: [{ kind: 'sessions', target: goal }] })],
      programmes: [programme],
      anchors: [],
      exercises: exerciseLibrary,
      ...over,
    }),
  )
    .proposals.map((p) => p.session)
    .filter((s) => s.programmeId === 'own-1');
const names = (xs: PlannedSession[]) => xs.map((s) => s.planDay?.name);
const past = (name: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: `past-${name}`,
  profileId: 'p-a',
  activityTypeId: 'bodyweight-vigorous',
  programmeId: 'own-1',
  planDay: { name },
  start: '2026-11-18T18:00',
  durationMin: 40,
  why: { de: '', en: '' },
  status: 'done',
  ...over,
});

describe('an own training plan', () => {
  it('puts its days into the week in order, with exercises and note', () => {
    const week = plan(own());
    expect(names(week)).toEqual(['A', 'B']);
    expect(week[0]).toMatchObject({
      planDay: { name: 'A', note: '4 × 6' },
      workout: { templateId: OWN_DAY, exerciseIds: ['push-up'] },
      durationMin: 40,
    });
    expect(week[0]!.why.de).toMatch(/^A am \S+: .*Tag 1 von 2 in „Mein Plan“/);
    expect(week[1]).not.toHaveProperty('workout');
  });

  it('goes on where the last week stopped, and repeats a missed day', () => {
    expect(names(plan(own(), { anchors: [past('B')] }))).toEqual(['C', 'A']);
    expect(names(plan(own(), { anchors: [past('B', { status: 'missed' })] }))).toEqual(['A', 'B']);
    // A day that is no longer in the plan starts it from the top.
    expect(names(plan(own(), { anchors: [past('Z')] }))).toEqual(['A', 'B']);
  });

  it('keeps the order when the days it prefers are late in the week', () => {
    const week = plan(own({ daysPerWeek: 3, weekdays: [5, 6] }));
    expect(names(week)).toEqual(['A', 'B', 'C']);
  });

  it('goes on inside a week that has a day already', () => {
    const monday = past('A', { start: `${MON}T18:00`, status: 'accepted' });
    const week = plan(own(), { anchors: [monday] });
    expect(names(week)).toEqual(['B']);
    expect(week[0]!.start > monday.start).toBe(true);
  });

  it('never plans more than the weekly goal', () => {
    expect(plan(own({ daysPerWeek: 3 }), {}, 2)).toHaveLength(2);
  });

  it('stays the same day when it moves; the short alternative is none of the plan', () => {
    const session = past('A', {
      start: `${MON}T18:00`,
      status: 'accepted',
      planDay: { name: 'A', note: 'früher' },
      workout: { templateId: OWN_DAY, exerciseIds: ['push-up'] },
    });
    const offers = replan(
      input({
        profiles: [profile({ hobbies: ['yoga'] })],
        programmes: [own()],
        anchors: [session],
        exercises: exerciseLibrary,
        availability: [
          {
            id: 'a',
            profileId: 'p-a',
            busy: [],
            windows: ([1, 2, 3] as const).map((d) => weekday(d, '18:00', '20:00')),
          },
        ],
      }),
      { sessionId: session.id, notBefore: `${MON}T08:00` },
    );
    expect(offers[0]).toMatchObject({
      kind: 'new-slot',
      session: { programmeId: 'own-1', planDay: { name: 'A', note: 'früher' }, workout: { exerciseIds: ['push-up'] } },
    });
    const short = offers.find((o) => o.kind === 'fallback');
    expect(short).toBeDefined();
    expect(short).toMatchObject({ session: { programmeId: undefined } });
    expect(short).not.toHaveProperty('session.planDay');
  });
});
