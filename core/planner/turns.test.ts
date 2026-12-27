import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { LoggedActivity, Place, PlannedSession, WeeklyGoal } from '../model/types.ts';
import { MON, input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { dateOfDay } from './time.ts';

const LIKES = ['mtb', 'jogging', 'yoga', 'brisk-walking', 'boxing'];
const ALL_DAY = ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({ day, from: '08:00', to: '12:00' }));
const base = (over: object = {}, own: object = {}) =>
  input({
    profiles: [profile({ hobbies: LIKES, goals: [{ kind: 'sessions', target: 2 }], style: 'simple', ...own })],
    programmes: [],
    anchors: [],
    availability: [{ id: 'a', profileId: 'p-a', windows: ALL_DAY, busy: [] }],
    ...over,
  });
const nextWeeks = (n: number, outcome: PlannedSession['status']) => {
  const weeks: string[][] = [];
  const anchors: PlannedSession[] = [];
  const logs: LoggedActivity[] = [];
  for (let w = 0; w < n; w++) {
    const plan = planWeek({ ...base({ anchors, logs }), weekStart: dateOfDay(MON, w * 7) });
    const picked = plan.proposals.map((p) => p.session);
    weeks.push(picked.map((s) => s.activityTypeId));
    for (const s of picked) {
      anchors.push({ ...s, status: outcome });
      if (outcome !== 'done') continue;
      const { id, profileId, activityTypeId, start, durationMin } = s;
      logs.push({
        id: `l-${id}`,
        profileId,
        activityTypeId,
        start,
        durationMin,
        source: 'manual',
        plannedSessionId: id,
      });
    }
  }
  return weeks;
};

describe('taking turns over the weeks', () => {
  it('brings up every activity when there are more of them than sessions', () => {
    expect(new Set(nextWeeks(3, 'done').flat())).toEqual(new Set(LIKES));
  });

  it('counts a turn that was planned and not done, so one missed sport does not push out the rest', () => {
    expect(new Set(nextWeeks(3, 'missed').flat())).toEqual(new Set(LIKES));
  });
});

describe('a missing place', () => {
  const CLASS: WeeklyGoal = { kind: 'sessions', target: 1, activityTypeIds: ['indoor-cycling-class'] };
  const rider = { hobbies: ['indoor-cycling-class'], goals: [CLASS] };
  const studio: Place = {
    id: 'pl',
    name: 'Studio',
    kind: 'own',
    membershipIds: [],
    categories: ['cycling'],
    equipment: [],
  };
  const kinds = (over: object, own: object) => planWeek(base(over, own)).notes.map((n) => n.kind);

  it('is said as such, not as a lack of time', () => {
    const { notes, proposals } = planWeek(base({ places: [] }, rider));
    expect(proposals).toEqual([]);
    expect(notes.map((n) => n.kind)).toEqual(['no-place']);
    const name = activityCatalogue.find((a) => a.id === 'indoor-cycling-class')!.name;
    expect(notes[0]!.text.de).toBe(
      `${name.de}: Dafür fehlt noch ein Ort. Leg ihn unter „Ich“ → „Orte“ an, dann plant Weekbeat es mit ein.`,
    );
    expect(notes[0]!.text.en).toContain('needs a place first');
  });

  it('is not mentioned once there is one, nor for what rests', () => {
    expect(kinds({ places: [studio] }, rider)).toEqual([]);
    const off = { ...rider, activityMix: [{ activityTypeId: 'indoor-cycling-class', amount: 'off' }] };
    expect(kinds({ places: [] }, off)).not.toContain('no-place');
  });
});
