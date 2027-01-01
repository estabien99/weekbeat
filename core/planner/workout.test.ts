import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import type { PlannedSession } from '../model/types.ts';
import { input, profile, saturdayMtb } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';

// Built-in workouts (issue #64): no hobbies, no programme, no membership: Weekbeat still has real sessions.
const plain = profile({ hobbies: [], goals: [{ kind: 'sessions', target: 3 }] });
const base = { programmes: [], anchors: [], memberships: [], exercises: exerciseLibrary };
const workouts = (p: ReturnType<typeof planWeek>) => p.proposals.filter((x) => x.session.workout);

describe('built-in workouts in the plan', () => {
  it('plans workouts without hobbies, programmes or memberships, up to the WHO strength days', () => {
    const plan = planWeek(input({ ...base, profiles: [plain] }));
    const w = workouts(plan);
    expect(w).toHaveLength(2);
    expect(w.every((x) => x.session.activityTypeId === 'bodyweight-moderate')).toBe(true);
    expect(w.every((x) => x.session.workout!.exerciseIds.length > 0)).toBe(true);
    // WHO: all major muscle groups on 2 days, so the full-body workout twice.
    expect(w.map((x) => x.session.workout!.templateId)).toEqual(['full-body', 'full-body']);
  });

  it('takes turns with the exercises, within a week and after the weeks before (#230)', () => {
    const ids = (p: ReturnType<typeof planWeek>) => workouts(p).map((x) => x.session.workout!.exerciseIds);
    const [a, b] = ids(planWeek(input({ ...base, profiles: [plain] })));
    expect(b).toHaveLength(a!.length);
    expect(new Set(b)).not.toEqual(new Set(a));
    const last = (exerciseIds: string[], start: string): PlannedSession => ({
      ...saturdayMtb,
      id: start,
      activityTypeId: 'bodyweight-moderate',
      start,
      status: 'done',
      workout: { templateId: 'full-body', exerciseIds },
    });
    const anchors = [last(a!, '2026-11-16T18:00'), last(b!, '2026-11-18T18:00')];
    const [c] = ids(planWeek(input({ ...base, anchors, profiles: [plain] })));
    expect(new Set(c)).not.toEqual(new Set(b));
  });

  it('plans no standing workout for people with a wheelchair sport, also on a strength path (#398)', () => {
    const sits = profile({ hobbies: ['wheeling'], goals: [{ kind: 'sessions', target: 3 }] });
    const pathFocus = [
      {
        profileId: sits.id,
        pathName: { de: 'x', en: 'x' },
        step: 1,
        steps: 4,
        categories: ['strength' as const],
        days: 2,
      },
    ];
    const plan = planWeek(input({ ...base, profiles: [sits], pathFocus }));
    expect(plan.proposals.length).toBeGreaterThan(0);
    expect(new Set(plan.proposals.map((x) => x.session.activityTypeId))).toEqual(new Set(['wheeling']));
  });

  it('names the workout and the WHO strength day in the why line', () => {
    const [first, second] = workouts(planWeek(input({ ...base, profiles: [plain] })));
    expect(first!.session.why.de).toMatch(/^Ganzkörper-Kraft am Montag: Krafttag 1 von 2, wie die WHO empfiehlt/);
    expect(first!.session.why.en).toMatch(/^Full-body strength on Monday: strength day 1 of 2, as the WHO recommends/);
    expect(second!.session.why.de).toContain('Krafttag 2 von 2');
  });

  it('plans none without exercises, keeping the old behaviour', () => {
    const plan = planWeek(input({ ...base, exercises: undefined, profiles: [plain] }));
    expect(plan.proposals).toEqual([]);
    expect(plan.notes.map((n) => n.kind)).toEqual(['no-activity']);
  });

  it('replaces the generic option of the same activity (home bodyweight training as a hobby)', () => {
    const plan = planWeek(input({ ...base, profiles: [profile({ hobbies: ['bodyweight-moderate'] })] }));
    const bodyweight = plan.proposals.filter((x) => x.session.activityTypeId === 'bodyweight-moderate');
    // The WHO strength days come as workouts; once they are there, the hobby is planned as it is.
    expect(bodyweight.map((x) => x.session.workout?.templateId)).toEqual(['full-body', 'full-body', undefined]);
  });

  it('counts strength days already in the week', () => {
    const strength = (id: string, start: string): PlannedSession => ({
      ...saturdayMtb,
      id,
      activityTypeId: 'weight-training',
      start,
      durationMin: 45,
    });
    const anchors = [strength('s1', '2026-11-23T18:00'), strength('s2', '2026-11-25T18:00')];
    const plan = planWeek(input({ ...base, anchors, profiles: [plain] }));
    expect(workouts(plan)).toEqual([]);
  });

  it('offers a workout next to MTB, as the complement rule asks for strength', () => {
    const plan = planWeek(input({ ...base, anchors: [saturdayMtb], profiles: [profile({ hobbies: ['mtb'] })] }));
    const w = workouts(plan);
    expect(w.length).toBeGreaterThan(0);
    // Cycling already works the legs (sourced muscle groups), so the upper body comes first.
    expect(w[0]!.session.workout!.templateId).toBe('upper-core');
  });

  it('keeps the workout when the session is moved', () => {
    const plan = planWeek(input({ ...base, profiles: [plain] }));
    const session = { ...workouts(plan)[0]!.session, status: 'accepted' as const };
    const offers = replan(input({ ...base, profiles: [plain], anchors: [session] }), {
      sessionId: session.id,
      notBefore: '2026-11-23T08:00',
    });
    const moved = offers.filter((o) => o.kind === 'new-slot');
    expect(moved.length).toBeGreaterThan(0);
    for (const o of moved) if (o.kind === 'new-slot') expect(o.session.workout).toEqual(session.workout);
  });
});

describe('workouts with the gear at home (#201)', () => {
  const gear = ['dumbbell' as const];
  const home = { ...base, gear, profiles: [plain] };

  it('plans them by itself, at home, and never without the gear', () => {
    const w = workouts(planWeek(input(home)));
    expect(w[0]!.session.workout!.templateId).toBe('full-body-dumbbell');
    expect(w[0]!.session.activityTypeId).toBe('weight-training');
    expect(w[0]!.session.placeId).toBe('home');
    // Without a place called home it needs none, although weights are an indoor activity.
    const [first] = workouts(planWeek(input({ ...home, places: [] })));
    expect(first!.session.workout!.templateId).toBe('full-body-dumbbell');
    expect(first!.session.placeId).toBeUndefined();
    expect(
      workouts(planWeek(input({ ...home, gear: ['pullUpBar'] }))).map((x) => x.session.workout!.templateId),
    ).toEqual(['full-body', 'full-body']);
  });

  it('never puts them at the gym or into a break at work', () => {
    const gym = {
      id: 'gym',
      name: 'Gym',
      kind: 'partner' as const,
      membershipIds: [],
      categories: [],
      equipment: ['dumbbell'],
      fromWorkMin: 0,
    };
    const lunch = { day: 1 as const, from: '12:00', to: '14:00', workBreak: true as const };
    const evening = { day: 3 as const, from: '18:00', to: '21:00' };
    const plan = planWeek(
      input({
        ...home,
        places: [gym],
        availability: [{ id: 'a', profileId: plain.id, windows: [lunch, evening], busy: [] }],
      }),
    );
    const withGear = workouts(plan).filter((x) => x.session.workout!.templateId === 'full-body-dumbbell');
    expect(withGear.map((x) => [x.session.placeId, x.session.start.slice(11, 13)])).toEqual([[undefined, '18']]);
  });

  it('respects that weights rest right now', () => {
    const resting = profile({
      hobbies: [],
      goals: plain.goals,
      activityMix: [{ activityTypeId: 'weight-training', amount: 'off' }],
    });
    const w = workouts(planWeek(input({ ...home, profiles: [resting] })));
    expect(w.map((x) => x.session.workout!.templateId)).toEqual(['full-body', 'full-body']);
  });

  it('keeps lifting at the gym on offer for someone who does that', () => {
    const lifter = profile({ hobbies: ['weight-training'], goals: [{ kind: 'sessions', target: 4 }] });
    const lifting = (p: ReturnType<typeof planWeek>) =>
      p.proposals.filter((x) => x.session.activityTypeId === 'weight-training' && !x.session.workout).length;
    const before = lifting(planWeek(input({ ...base, profiles: [lifter] })));
    expect(before).toBeGreaterThan(0);
    expect(lifting(planWeek(input({ ...home, profiles: [lifter] })))).toBe(before);
  });

  it('moves one to another evening at home', () => {
    const plan = planWeek(input(home));
    const session = { ...workouts(plan)[0]!.session, status: 'accepted' as const };
    const offers = replan(input({ ...home, anchors: [session] }), { sessionId: session.id, notBefore: session.start });
    const slots = offers.filter((o) => o.kind === 'new-slot');
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0]!.session!.workout!.templateId).toBe('full-body-dumbbell');
  });
});
