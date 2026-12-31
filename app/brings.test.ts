import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PlannedSession, Profile } from '../core/index.ts';
import { barState, bringsOf, gapOf, helpsGoal, unsureOf, weekBars } from './brings.ts';
import { kindsOf, lanesOf, type DayLine } from './lanes.ts';

const MON = '2026-11-23';
const TODAY = '2026-11-25';
const me = (over: Partial<Profile> = {}) =>
  ({
    id: 'p',
    hobbies: ['hiking', 'stretching'],
    goals: [{ kind: 'sessions', target: 4 }],
    aim: { id: 'a', kind: 'fitter', since: MON },
    game: { enabled: true },
    ...over,
  }) as Profile;
const log = (activityTypeId: string, on: string) =>
  ({
    id: `${activityTypeId}${on}`,
    profileId: 'p',
    activityTypeId,
    start: `${on}T18:00`,
    durationMin: 45,
    source: 'manual',
  }) as LoggedActivity;
const plan = (activityTypeId: string, on: string) =>
  ({ ...log(activityTypeId, on), status: 'accepted', why: { de: '', en: '' } }) as unknown as PlannedSession;
const bars = (
  profile: Profile,
  logs: LoggedActivity[],
  sessions: PlannedSession[],
  skill?: { done: number; ahead: number },
) => weekBars(profile, MON, TODAY, { logs, sessions, skill });

describe('what a record brings (#339)', () => {
  it('follows the same rules as the planner, and fun is the person’s own list', () => {
    expect(bringsOf(me(), 'hiking')).toEqual(['endurance', 'fun']);
    expect(bringsOf(me(), 'yoga')).toEqual(['strength', 'mobility']);
    expect(bringsOf(me(), 'stretching')).toEqual(['mobility', 'fun']);
    expect(bringsOf(me(), 'bouldering')).toEqual(['strength']);
    expect(bringsOf(me(), 'amrap')).toEqual(['endurance', 'strength']);
    expect(bringsOf(me(), 'unknown')).toEqual([]);
  });
});

describe('the bars of the week (#339)', () => {
  it('puts what the goal asks for first and names one gap', () => {
    const all = bars(me(), [log('hiking', '2026-11-24')], [plan('stretching', '2026-11-27')]);
    expect(all.map((b) => [b.id, b.done, b.planned, b.target])).toEqual([
      ['endurance', 1, 0, 2],
      ['strength', 0, 0, 2],
      ['mobility', 0, 1, undefined],
      ['fun', 1, 1, undefined],
    ]);
    const gap = gapOf(all);
    expect(gap?.id).toBe('endurance');
    expect(all.map((b) => barState(b, gap))).toEqual(['missing', 'open', 'extra', 'extra']);
    expect(all.map((b) => barState(b, undefined))).toEqual(['open', 'open', 'extra', 'extra']);
  });

  it('misses nothing once the week has all the sessions the person wants', () => {
    const own = [plan('hiking', '2026-11-26'), plan('hiking', '2026-11-28'), plan('stretching', '2026-11-27')];
    const all = bars(me(), [log('hiking', '2026-11-24')], own);
    expect(gapOf(all)).toBeUndefined();
    expect(all.slice(0, 2).map((b) => barState(b, undefined))).toEqual(['planned', 'full']);
    const done = bars(me(), [log('hiking', '2026-11-24'), log('hiking', '2026-11-25')], []);
    expect(barState(done[0]!, gapOf(done))).toBe('done');
  });

  it('asks about a past session before anything counts as missing', () => {
    const past = plan('hiking', '2026-11-24');
    const gap = gapOf(bars(me(), [], [past]))!;
    const unsure = (logs: LoggedActivity[], s = past) => unsureOf(gap, [s], logs, me(), MON, TODAY);
    expect(unsure([])).toEqual(past);
    expect(unsure([{ ...log('hiking', '2026-11-24'), plannedSessionId: past.id }])).toBeUndefined();
    expect(unsure([], plan('stretching', '2026-11-24'))).toBeUndefined();
    expect(unsure([], plan('hiking', TODAY))).toBeUndefined();
  });

  it('asks for the sport of the goal, and for nothing without a goal', () => {
    const sport = me({ aim: { id: 'a', kind: 'sport', activityTypeId: 'bouldering', since: MON } });
    const all = bars(sport, [], [], { done: 1, ahead: 1 });
    expect(all.map((b) => [b.id, b.target])).toEqual([
      ['sport', 2],
      ['strength', 1],
      ['skill', undefined],
    ]);
    // Climbing is the sport itself, so it is no answer to the strength next to it (#365).
    const climbed = bars(sport, [log('bouldering', '2026-11-23'), log('sport-climbing', '2026-11-24')], []);
    expect(climbed.find((b) => b.id === 'strength')?.done).toBe(0);
    expect(gapOf(climbed)?.id).toBe('sport');
    expect(helpsGoal(sport, all, 'bodyweight-circuit')).toBe(true);
    expect(helpsGoal(sport, all, 'bouldering')).toBe(true);
    expect(helpsGoal(sport, all, 'hiking')).toBe(false);
    const free = bars(me({ aim: undefined } as unknown as Partial<Profile>), [log('hiking', '2026-11-24')], []);
    expect(free.every((b) => b.target === undefined)).toBe(true);
    expect(helpsGoal(me({ aim: undefined } as unknown as Partial<Profile>), free, 'hiking')).toBe(false);
  });

  it('counts the sport of the big day, and what a number counts (#341)', () => {
    const big = { activityTypeId: 'mtb', distanceKm: 100, date: '2027-05-16', since: MON };
    const day = me({
      aim: { id: 'a', kind: 'day', since: MON },
      bigGoal: big as Profile['bigGoal'],
    } as Partial<Profile>);
    expect(helpsGoal(day, [], 'mtb')).toBe(true);
    expect(helpsGoal(day, [], 'yoga')).toBe(false);
    const number = (over: object) =>
      me({
        aim: { id: 'a', kind: 'number', collectId: 'n', since: MON },
        collectGoals: [{ id: 'n', kind: 'total', unit: 'sessions', target: 500, since: MON, ...over }] as never,
      });
    expect(helpsGoal(number({}), [], 'yoga')).toBe(true);
    expect(helpsGoal(number({ activityTypeIds: ['mtb'] }), [], 'yoga')).toBe(false);
    expect(helpsGoal(number({ unit: 'km' }), [], 'yoga')).toBe(false);
    expect(helpsGoal(number({ unit: 'km' }), [], 'mtb')).toBe(true);
    expect(helpsGoal(number({ kind: 'number', exerciseId: 'push-up' }), [], 'yoga')).toBe(false);
  });
});

describe('the rows of the week (#339)', () => {
  const line = (name: string, over: Partial<DayLine> = {}): DayLine => ({ name, text: name, look: 'planned', ...over });

  it('keeps one row per record, sessions before what is short', () => {
    const lanes = lanesOf(
      [
        { lines: [line('Treppe', { small: true }), line('Yoga')] },
        { lines: [line('Yoga'), { text: 'frei', look: 'none' }] },
      ],
      'Weitere',
    );
    expect(lanes.map((l) => [l.name, l.lines.length])).toEqual([
      ['Yoga', 2],
      ['Treppe', 1],
    ]);
  });

  it('puts variations of a sport into one row and says which they are', () => {
    const record = 'Bodyweight workout';
    const lanes = lanesOf(
      [
        { lines: [line('Freeletics (bodyweight)', { record })] },
        { lines: [line('Core round', { record }), line('Yoga')] },
      ],
      'More',
    );
    expect(lanes.map((l) => [l.name, kindsOf(l)])).toEqual([
      [record, ['Freeletics (bodyweight)', 'Core round']],
      ['Yoga', []],
    ]);
  });

  it('lets what does not fit share the last row', () => {
    const lanes = lanesOf([{ lines: Array.from({ length: 10 }, (_, i) => line(`n${i}`)) }], 'Weitere');
    expect(lanes).toHaveLength(8);
    expect(lanes[7]).toMatchObject({ name: 'Weitere' });
    expect(lanes[7]!.lines).toHaveLength(3);
  });
});
