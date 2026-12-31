import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { Aim, LoggedActivity, Profile } from '../model/types.ts';
import { aimParts, servesPart } from './aimParts.ts';
import { WINDOWS, act, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import type { PlanInput } from './types.ts';

const FITTER: Aim = { id: 'a', kind: 'fitter', since: '2026-11-01' };
const BOULDER: Aim = { ...FITTER, kind: 'sport', activityTypeId: 'bouldering' };
const HALL = {
  id: 'hall',
  name: 'Halle',
  kind: 'own' as const,
  membershipIds: [],
  categories: ['climbing' as const],
  equipment: [],
};
const person = (over: Partial<Profile> = {}) => profile({ aim: FITTER, ...over });
const plan = (over: Partial<Profile>, more: Partial<PlanInput> = {}) =>
  planWeek(
    input({
      profiles: [person(over)],
      programmes: [],
      anchors: [],
      places: [HALL],
      exercises: exerciseLibrary,
      ...more,
    }),
  ).proposals.map((p) => p.session);
const kinds = (sessions: ReturnType<typeof plan>) => sessions.map((s) => act(s.activityTypeId).category);
const parts = (over: Partial<Profile>) =>
  aimParts(person(over), activityCatalogue, knowledgeRules).map((p) => `${p.id}:${p.target}`);

describe('the parts of the goal in front (#320)', () => {
  it.each([
    [1, []],
    [2, ['endurance:1', 'strength:1']],
    [3, ['endurance:1', 'strength:1']],
    [4, ['endurance:2', 'strength:2']],
    [6, ['endurance:2', 'strength:2']],
  ])('asks "Fitter werden" with %i sessions for %j, never more than fits', (target, expected) => {
    expect(parts({ goals: [{ kind: 'sessions', target }] })).toEqual(expected);
  });

  it('asks a sport for half the week, unless the person wants less of it', () => {
    expect(parts({ aim: { ...BOULDER, activityTypeId: 'mtb' } })).toEqual(['sport:2']);
    expect(parts({ aim: BOULDER, activityMix: [{ activityTypeId: 'bouldering', amount: 'less' }] })).toEqual([]);
  });

  it('asks a climbing goal for one strength session too, where there is room (#365)', () => {
    const of = (over: Partial<Profile>) => parts({ aim: BOULDER, ...over });
    const sessions = (target: number) => ({ goals: [{ kind: 'sessions' as const, target }] });
    expect(of(sessions(2))).toEqual(['sport:1']);
    expect(of(sessions(3))).toEqual(['sport:2', 'strength:1']);
    expect(of(sessions(6))).toEqual(['sport:3', 'strength:1']);
    const off = (id: string) => ({ activityMix: [{ activityTypeId: id, amount: 'off' as const }] });
    expect(of({ hobbies: [], ...off('bodyweight-circuit') })).toEqual(['sport:2']);
    expect(of({ hobbies: [], ...off('yoga') })).toEqual(['sport:2', 'strength:1']);
  });

  it('asks nothing without a goal, or where the own goals say it more exactly', () => {
    expect(parts({ aim: undefined })).toEqual([]);
    expect(parts({ aim: { ...FITTER, kind: 'week' } })).toEqual([]);
    expect(parts({ goals: [{ kind: 'sessions', target: 3, categories: ['cycling'] }] })).toEqual([]);
  });

  it('is the same for who likes it simple, and leaves out what somebody declined or what is not made for them', () => {
    expect(parts({ style: 'simple', hobbies: ['jogging'] })).toEqual(['endurance:1', 'strength:1']);
    expect(
      parts({ hobbies: ['jogging'], activityMix: [{ activityTypeId: 'bodyweight-circuit', amount: 'off' }] }),
    ).toEqual(['endurance:1']);
    expect(parts({ hobbies: ['wheeling', 'handbike'] })).toEqual(['endurance:1']);
  });

  it('knows what brings what', () => {
    const [endurance, strength] = aimParts(person(), activityCatalogue, knowledgeRules);
    const both = (id: string) => [endurance, strength].map((p) => servesPart(p!, act(id), knowledgeRules));
    expect(both('mtb')).toEqual([true, false]);
    expect(both('weight-training')).toEqual([false, true]);
    expect(both('pilates')).toEqual([false, true]);
    expect(both('bouldering')).toEqual([false, true]);
    expect(both('amrap')).toEqual([true, true]);
    expect(both('gymnastics')).toEqual([false, false]);
    expect(both('archery')).toEqual([false, false]);
    expect(both('kettlebell')).toEqual([true, true]);
  });
});

describe('a week for the goal in front (#320)', () => {
  it('brings strength into a week of bike and hiking, and the own sports stay in front', () => {
    const week = kinds(plan({ hobbies: ['mtb', 'hiking'] }));
    expect(week).toHaveLength(3);
    expect(week.filter((c) => c === 'strength')).toHaveLength(1);
  });

  it('puts one full-body workout next to the bouldering for a bouldering goal, within the own number (#365)', () => {
    const week = plan({ hobbies: ['bouldering'], aim: BOULDER });
    expect(kinds(week).sort()).toEqual(['climbing', 'climbing', 'strength']);
    expect(week.find((s) => s.workout)?.why.de).toContain('bringt Kraft für dein Ziel');
  });

  it('adds nothing where the own sports bring both', () => {
    const two = plan({ hobbies: ['jogging', 'yoga'], goals: [{ kind: 'sessions', target: 2 }] });
    expect(two.map((s) => s.activityTypeId).sort()).toEqual(['jogging', 'yoga']);
  });

  it('brings a walk to somebody who picked only pilates, and pilates stays', () => {
    const two = plan({ hobbies: ['pilates'], goals: [{ kind: 'sessions', target: 2 }] });
    expect(two.map((s) => s.activityTypeId).sort()).toEqual(['brisk-walking', 'pilates']);
  });

  it('brings a walk also when the only endurance they like is never planned', () => {
    const two = plan({ hobbies: ['horse-riding', 'yoga'], goals: [{ kind: 'sessions', target: 2 }] });
    expect(two.map((s) => s.activityTypeId).sort()).toEqual(['brisk-walking', 'yoga']);
  });

  it('never makes the week bigger', () => {
    for (const target of [1, 2, 3, 5])
      expect(plan({ goals: [{ kind: 'sessions', target }] }).length).toBeLessThanOrEqual(target);
  });

  it('says what a session does for the goal, and why this sport', () => {
    const why = plan({ hobbies: ['mtb', 'bouldering', 'hiking'] }).map((s) => s.why.de);
    expect(why.filter((w) => w.includes('für dein Ziel „Fitter werden“'))).toHaveLength(2);
    expect(why.some((w) => w.includes('bringt Kraft'))).toBe(true);
    expect(why.some((w) => w.includes('Wochenziel'))).toBe(false);
  });
});

describe('weeks that look alike (#320)', () => {
  const log = (activityTypeId: string, start: string): LoggedActivity => ({
    id: start,
    profileId: 'p-a',
    activityTypeId,
    start,
    durationMin: 45,
    source: 'manual',
  });
  it('puts a sport on the weekday it was on last week', () => {
    const goals = [{ kind: 'sessions' as const, target: 1 }];
    const at = (logs: LoggedActivity[]) =>
      plan({ hobbies: ['jogging'], goals, aim: undefined }, { logs }).map((s) => s.start.slice(0, 10));
    expect(at([])).toEqual(['2026-11-23']);
    expect(at([log('jogging', '2026-11-19T18:00')])).toEqual(['2026-11-26']);
  });
});

it('keeps hikes in daylight and says so (#320)', () => {
  const daylight = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-11-${23 + i}`,
    sunrise: '07:50',
    sunset: '16:20',
  }));
  const over = input({
    profiles: [profile({ hobbies: ['hiking'] })],
    programmes: [],
    anchors: [],
    daylight,
    availability: [{ id: 'av', profileId: 'p-a', windows: [weekday(1, '18:00', '20:00')], busy: [] }],
  });
  const dark = planWeek(over);
  expect(dark.proposals.map((p) => p.session.activityTypeId)).not.toContain('hiking');
  const note = dark.notes.find((n) => n.kind === 'dark');
  expect(note?.text.de).toContain('Wandern');
  expect(note?.text.de).not.toContain('mit Licht');
  const weekend = planWeek({ ...over, availability: [{ id: 'av', profileId: 'p-a', windows: WINDOWS, busy: [] }] });
  expect(weekend.proposals.find((p) => p.session.activityTypeId === 'hiking')?.session.start).toBe('2026-11-28T09:00');
});

it('leaves the weekend with daylight to the ride and takes a dark evening for the hall (#320)', () => {
  const daylight = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-11-${23 + i}`,
    sunrise: '07:50',
    sunset: '16:20',
  }));
  const week = planWeek(
    input({
      profiles: [profile({ hobbies: ['bouldering', 'mtb'], goals: [{ kind: 'sessions', target: 2 }] })],
      programmes: [],
      anchors: [],
      places: [HALL],
      daylight,
      availability: [
        {
          id: 'av',
          profileId: 'p-a',
          windows: [weekday(2, '18:00', '20:00'), weekday(4, '18:00', '20:00'), weekday(6, '09:00', '12:00')],
          busy: [],
        },
      ],
    }),
  ).proposals.map((p) => p.session);
  expect(week.map((s) => s.activityTypeId).sort()).toEqual(['bouldering', 'mtb']);
  expect(week.find((s) => s.activityTypeId === 'mtb')!.start.slice(0, 10)).toBe('2026-11-28');
});
