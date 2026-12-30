import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import type { ActivityMix, Place, Profile, TimeWindow } from '../model/types.ts';
import { sunTimes } from './daylight.ts';
import { MON, WINDOWS, gym, home, input, profile, weekday } from './fixtures.ts';
import { planWeek } from './plan.ts';
import { replan } from './replan.ts';
import type { Daylight, PlanInput } from './types.ts';
import { buildWeek } from './week.ts';

const plan = (person: Partial<Profile>, over: Partial<PlanInput> = {}, windows: TimeWindow[] = WINDOWS) =>
  planWeek(
    input({
      profiles: [profile({ goals: [{ kind: 'sessions', target: 4 }], ...person })],
      availability: [{ id: 'av', profileId: 'p-a', windows, busy: [] }],
      programmes: [],
      anchors: [],
      places: [],
      exercises: exerciseLibrary,
      ...over,
    }),
  );
const ids = (p: ReturnType<typeof plan>) => p.proposals.map((x) => x.session.activityTypeId);
const count = (xs: string[], id: string) => xs.filter((x) => x === id).length;
const mix = (activityTypeId: string, amount: ActivityMix['amount']): ActivityMix => ({ activityTypeId, amount });

describe('more, less and not right now', () => {
  const hobbies = ['bodyweight-moderate', 'mtb'];

  it('gives "more" the larger and "less" the smaller share', () => {
    expect(count(ids(plan({ hobbies })), 'mtb')).toBe(2);
    expect(count(ids(plan({ hobbies, activityMix: [mix('mtb', 'less')] })), 'mtb')).toBe(1);
    expect(count(ids(plan({ hobbies, activityMix: [mix('mtb', 'more')] })), 'mtb')).toBe(3);
    const more = ids(plan({ hobbies, activityMix: [mix('bodyweight-moderate', 'more')] }));
    expect(count(more, 'bodyweight-moderate')).toBe(3);
  });

  it('gives the sport of the goal in front a little more, unless the person chose an amount (#288)', () => {
    const aim = { id: 'a', kind: 'sport' as const, since: '2026-11-01', activityTypeId: 'mtb' };
    expect(count(ids(plan({ hobbies, aim })), 'mtb')).toBe(3);
    expect(count(ids(plan({ hobbies, aim, activityMix: [mix('mtb', 'less')] })), 'mtb')).toBe(1);
    expect(count(ids(plan({ hobbies, aim: { ...aim, kind: 'day' } })), 'mtb')).toBe(2);
  });

  it('suggests nothing of what rests, not even as a complement', () => {
    expect(ids(plan({ hobbies, activityMix: [mix('mtb', 'off')] }))).not.toContain('mtb');
    const cyclist = plan({ hobbies: ['mtb'], activityMix: [mix('bodyweight-moderate', 'off')] });
    expect(ids(cyclist)).not.toContain('bodyweight-moderate');
  });

  it("keeps a coach plan's sessions, also when the activity rests as a hobby", () => {
    const withCoach = plan(
      { hobbies: ['mtb'], activityMix: [mix('bodyweight-vigorous', 'off')] },
      { programmes: input().programmes },
    );
    expect(count(ids(withCoach), 'bodyweight-vigorous')).toBe(2);
  });
});

describe('daylight', () => {
  const light = (sunrise: string, sunset: string): Daylight[] =>
    Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${23 + i}`, sunrise, sunset }));

  it('keeps outdoor rides between sunrise and sunset', () => {
    const p = plan({ hobbies: ['mtb', 'jogging'] }, { daylight: light('07:50', '16:20') });
    const rides = p.proposals.filter((x) => x.session.activityTypeId === 'mtb');
    expect(rides.map((r) => r.session.start.slice(0, 10))).toEqual(['2026-11-28']);
    // Running goes on lit streets.
    expect(ids(p)).toContain('jogging');
  });

  it('starts a morning ride at sunrise', () => {
    // One session a day: without the sessions for balance, which would take the day at 06:00.
    const rules = input().rules.filter((r) => r.part !== 'complement');
    const p = plan({ hobbies: ['mtb'] }, { daylight: light('07:50', '16:20'), exercises: [], rules }, [
      weekday(6, '06:00', '09:00'),
    ]);
    expect(p.proposals.find((x) => x.session.activityTypeId === 'mtb')?.session.start).toBe('2026-11-28T07:50');
  });

  it('says so when a hobby only fails because it is dark, and not with lights', () => {
    const evenings = [weekday(1, '18:00', '20:00'), weekday(3, '18:00', '20:00')];
    const dark = plan({ hobbies: ['mtb'] }, { daylight: light('07:50', '16:20') }, evenings);
    expect(ids(dark)).not.toContain('mtb');
    expect(dark.notes.filter((n) => n.kind === 'dark')).toHaveLength(1);
    const lit = plan({ hobbies: ['mtb'], ridesInDark: true }, { daylight: light('07:50', '16:20') }, evenings);
    expect(ids(lit)).toContain('mtb');
    expect(lit.notes.some((n) => n.kind === 'dark')).toBe(false);
  });

  it('works out sunrise and sunset within a few minutes', () => {
    // Berlin, 21.12.2026: sunrise 08:15, sunset 15:54 (CET, UTC+1); 21.06.2026: 04:43 and 21:33 (CEST, UTC+2).
    const near = (d: Date | undefined, iso: string) =>
      expect(Math.abs(d!.getTime() - Date.parse(iso))).toBeLessThan(4 * 60_000);
    const winter = sunTimes('2026-12-21', 52.52, 13.4);
    near(winter?.sunrise, '2026-12-21T07:15:00Z');
    near(winter?.sunset, '2026-12-21T14:54:00Z');
    const summer = sunTimes('2026-06-21', 52.52, 13.4);
    near(summer?.sunrise, '2026-06-21T02:43:00Z');
    near(summer?.sunset, '2026-06-21T19:33:00Z');
    expect(sunTimes('2026-12-21', 78, 15)).toBeUndefined();
  });
});

describe('work breaks', () => {
  const lunch: TimeWindow = { day: 2, from: '12:00', to: '12:50', workBreak: true };
  const nearGym: Place = { ...gym, id: 'near', openingHours: undefined, travelMin: 30, fromWorkMin: 5 };

  it('plans only places near work, counted from work, cut to what the break leaves', () => {
    const p = plan({ hobbies: ['weight-training'] }, { places: [gym, nearGym] }, [lunch]);
    expect(p.proposals).toHaveLength(1);
    const s = p.proposals[0]!.session;
    expect([s.placeId, s.start, s.durationMin]).toEqual(['near', '2026-11-24T12:05', 40]);
    expect(s.why.de).toContain('Arbeitspause');
  });

  it('plans no ride and nothing at a place far from work', () => {
    const p = plan({ hobbies: ['mtb', 'weight-training'] }, { places: [gym], exercises: [] }, [lunch]);
    expect(ids(p)).not.toContain('mtb');
    expect(ids(p)).not.toContain('weight-training');
  });

  it('leaves out what would get too short, and never cuts a coach session', () => {
    const far = { ...nearGym, fromWorkMin: 20 };
    expect(ids(plan({ hobbies: ['weight-training'] }, { places: [far], exercises: [] }, [lunch]))).not.toContain(
      'weight-training',
    );
    const coach = {
      ...input().programmes[0]!,
      typicalSessions: [{ activityTypeId: 'hiit', durationMin: 55, equipment: [] }],
    };
    expect(ids(plan({ hobbies: [] }, { programmes: [coach], exercises: [] }, [lunch]))).not.toContain('hiit');
  });

  it('counts the way from work for a session already accepted in a break', () => {
    const fixed = {
      id: 's',
      profileId: 'p-a',
      activityTypeId: 'weight-training',
      placeId: 'near',
      start: '2026-11-24T12:05',
      durationMin: 40,
      why: { de: '', en: '' },
      status: 'accepted' as const,
    };
    // From home it would be 30 minutes.
    const over = input({
      availability: [{ id: 'av', profileId: 'p-a', windows: [lunch], busy: [] }],
      places: [nearGym],
      anchors: [fixed],
    });
    expect(buildWeek(profile(), over).done.map((d) => d.travelMin)).toEqual([5]);
  });

  it('keeps the break for what is near work, but never moves a coach day for it', () => {
    const wed: TimeWindow = { day: 3, from: '12:00', to: '13:30', workBreak: true };
    const early = ([1, 2, 3, 4, 5] as const).map((day) => ({ day, from: '06:00', to: '07:30' }));
    const hall: Place = { ...nearGym, categories: ['climbing'], travelMin: 15 };
    const coach = input().programmes[0]!;
    const starts = (programme: typeof coach) =>
      plan(
        { hobbies: ['bouldering'], goals: [{ kind: 'sessions', target: 3 }] },
        { programmes: [programme], places: [hall] },
        [...early, wed],
      ).proposals.map((x) => `${x.session.activityTypeId} ${x.session.start.slice(8, 16)}`);
    expect(starts(coach)).toContain('bouldering 25T12:05');
    const set = starts({ ...coach, weekdays: [1, 3] });
    expect(set).toContain('bodyweight-vigorous 25T06:00');
    expect(set.some((x) => x.startsWith('bouldering'))).toBe(true);
  });

  it('offers no "at home" fallback inside a work break', () => {
    const session = {
      id: 's',
      profileId: 'p-a',
      activityTypeId: 'yoga',
      start: `${MON}T18:00`,
      durationMin: 45,
      why: { de: '', en: '' },
      status: 'accepted' as const,
    };
    const offers = replan(
      input({
        profiles: [profile({ hobbies: ['yoga'] })],
        availability: [{ id: 'av', profileId: 'p-a', windows: [lunch], busy: [] }],
        anchors: [session],
        programmes: [],
        places: [home],
      }),
      { sessionId: 's', notBefore: `${MON}T00:00` },
    );
    expect(offers.some((o) => o.kind === 'fallback')).toBe(false);
  });
});
