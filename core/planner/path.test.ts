import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../model/types.ts';
import { act, input, profile } from './fixtures.ts';
import { matchesFocus } from './path.ts';
import { planWeek } from './plan.ts';
import type { PathFocus } from './types.ts';

// A runner with no strength hobby and no programme: without a path the planner fills the goal with jogging.
const runner = (over: Parameters<typeof input>[0] = {}) =>
  input({ profiles: [profile({ hobbies: ['jogging'] })], programmes: [], anchors: [], ...over });

const twoStrengthDays: PathFocus = {
  profileId: 'p-a',
  pathName: { de: 'Kraft-Grundlagen', en: 'Strength basics' },
  step: 3,
  steps: 4,
  categories: ['strength'],
  days: 2,
};

const strengthDays = (plan: ReturnType<typeof planWeek>) =>
  new Set(
    plan.proposals
      .filter((p) => act(p.session.activityTypeId).category === 'strength')
      .map((p) => p.session.start.slice(0, 10)),
  ).size;

const strength = (id: string, start: string): PlannedSession => ({
  id,
  profileId: 'p-a',
  activityTypeId: 'bodyweight-moderate',
  start,
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'accepted',
});

describe('path focus (#107)', () => {
  it('plans no strength for the runner without a path', () => {
    expect(strengthDays(planWeek(runner()))).toBe(0);
  });

  it('fills the goal with the days the current step asks for, never more sessions', () => {
    const plan = planWeek(runner({ pathFocus: [twoStrengthDays] }));
    expect(plan.proposals).toHaveLength(3);
    expect(strengthDays(plan)).toBe(2);
  });

  it('ranks matching sessions above the hobby while the step is open', () => {
    // Without the path term the hobby takes one of the three slots; with it, all three days serve the step.
    const plan = planWeek(runner({ pathFocus: [{ ...twoStrengthDays, days: 3 }] }));
    expect(strengthDays(plan)).toBe(3);
  });

  it('does not count a second matching session on the same day', () => {
    // Only Monday evening is free besides Saturday: a second strength session that day would add no step day.
    const plan = planWeek(
      runner({
        anchors: [strength('s1', '2026-11-23T18:00')],
        availability: [
          {
            id: 'av-a',
            profileId: 'p-a',
            windows: [{ day: 1, from: '17:00', to: '20:00' }],
            busy: [],
          },
        ],
        pathFocus: [twoStrengthDays],
      }),
    );
    expect(plan.proposals.every((p) => !p.session.why.de.includes('Schritt'))).toBe(true);
  });

  it('says which step a session serves', () => {
    const plan = planWeek(runner({ pathFocus: [twoStrengthDays] }));
    const whys = plan.proposals.map((p) => p.session.why.de);
    expect(whys.some((w) => w.includes('Schritt 3 von 4 in „Kraft-Grundlagen“'))).toBe(true);
    expect(
      plan.proposals.map((p) => p.session.why.en).some((w) => w.includes('step 3 of 4 in "Strength basics"')),
    ).toBe(true);
  });

  it('adds nothing once this week has the days', () => {
    const anchors = [strength('s1', '2026-11-23T18:00'), strength('s2', '2026-11-24T18:00')];
    const plan = planWeek(runner({ anchors, pathFocus: [twoStrengthDays] }));
    expect(strengthDays(plan)).toBe(0);
    expect(plan.proposals.every((p) => !p.session.why.de.includes('Schritt'))).toBe(true);
  });

  it('ignores strength days of other weeks', () => {
    const anchors = [strength('s1', '2026-11-16T18:00'), strength('s2', '2026-11-17T18:00')];
    expect(strengthDays(planWeek(runner({ anchors, pathFocus: [twoStrengthDays] })))).toBe(2);
  });

  it('never plans beyond the goal for a path', () => {
    const met = runner({
      profiles: [profile({ hobbies: ['jogging'], goals: [{ kind: 'sessions', target: 1 }] })],
      anchors: [{ ...strength('s1', '2026-11-23T18:00'), activityTypeId: 'jogging' }],
      pathFocus: [twoStrengthDays],
    });
    expect(planWeek(met).proposals).toHaveLength(0);
  });

  it('only applies to its own person', () => {
    expect(strengthDays(planWeek(runner({ pathFocus: [{ ...twoStrengthDays, profileId: 'p-b' }] })))).toBe(0);
  });

  it('matches by impact as well as category', () => {
    const impact: PathFocus = { ...twoStrengthDays, categories: undefined, minImpact: 'medium', days: 3 };
    const plan = planWeek(
      input({ profiles: [profile({ hobbies: ['cycling'] })], programmes: [], anchors: [], pathFocus: [impact] }),
    );
    expect(plan.proposals.filter((p) => act(p.session.activityTypeId).impact === 'medium').length).toBeGreaterThan(0);
  });

  it('matches by activity, so a yoga step wants yoga and not any mobility session', () => {
    const yoga: PathFocus = { ...twoStrengthDays, categories: undefined, activityIds: ['yoga'], days: 1 };
    expect(matchesFocus(yoga, act('yoga'))).toBe(true);
    expect(matchesFocus(yoga, act('stretching'))).toBe(false);
    const plan = planWeek(runner({ pathFocus: [yoga] }));
    expect(plan.proposals.some((p) => p.session.activityTypeId === 'yoga')).toBe(true);
  });
});

describe('micro sessions (#107)', () => {
  const done = (micro: boolean) => ({
    id: `l-${micro}`,
    profileId: 'p-a',
    activityTypeId: 'jogging',
    start: '2026-11-23T07:00',
    durationMin: 5,
    source: 'manual',
    ...(micro ? { micro: true as const } : {}),
  });

  it('never fill the week’s goal or take a slot', () => {
    const base = planWeek(runner()).proposals.length;
    expect(planWeek(runner({ logs: [done(false)] })).proposals.length).toBe(base - 1);
    expect(planWeek(runner({ logs: [done(true)] })).proposals.length).toBe(base);
  });
});
