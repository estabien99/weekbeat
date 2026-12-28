import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { knowledgeRules } from '../../knowledge/index.ts';
import { furthest, latelyFor, leadsTo, longKm, trainingFor, wayTo, weeksTo } from './bigGoal.ts';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { createHousehold, setBigGoal } from './repo.ts';
import type { BigGoal, LoggedActivity, PlannedSession } from './types.ts';

const MON = '2026-11-23'; // date -d 2026-11-23 +%A → Monday
const RIDE: BigGoal = {
  activityTypeId: 'cycling',
  distanceKm: 100,
  date: '2027-02-20', // date -d 2027-02-20 +%A → Saturday, 12 weeks later
  from: { distanceKm: 40, durationMin: 120 },
  since: '2026-11-20',
};
const ride = (start: string, km: number | undefined, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: start,
  profileId: 'p',
  activityTypeId: 'cycling',
  start: `${start}T10:00`,
  durationMin: 180,
  source: 'manual',
  ...(km ? { distanceKm: km } : {}),
  ...over,
});
const lately = (logs: LoggedActivity[], sessions: PlannedSession[] = [], goal = RIDE) =>
  latelyFor(goal, 'p', { logs, sessions, now: '2026-11-18T10:00' }, MON, knowledgeRules);

describe('the way to a big goal', () => {
  it('counts the weeks between the two Mondays', () => {
    expect(weeksTo(RIDE, MON)).toBe(12);
    expect(weeksTo(RIDE, '2027-02-15')).toBe(0);
    expect(weeksTo(RIDE, '2027-02-22')).toBe(-1);
  });

  it('grows by the rule’s step at most, gets less in the last two weeks and ends with the day', () => {
    const way = wayTo(RIDE, 40, MON, knowledgeRules);
    expect(way).toHaveLength(13);
    expect(way[0]).toEqual({ week: MON, km: 43, kind: 'grow' });
    let before = 40;
    for (const w of way.filter((x) => x.kind === 'grow')) {
      expect(w.km).toBeLessThanOrEqual(before * 1.1 + 1e-6);
      expect(w.km).toBeGreaterThanOrEqual(before);
      before = w.km;
    }
    expect(furthest(way)).toBe(100);
    expect(way.slice(-2)).toEqual([
      { week: '2027-02-08', km: 59, kind: 'less' },
      { week: '2027-02-15', km: 100, kind: 'day' },
    ]);
  });

  it('says how far it goes when the date is close, and takes no bigger steps for it', () => {
    const way = wayTo({ ...RIDE, date: '2026-12-19' }, 40, MON, knowledgeRules);
    expect(way.map((w) => w.km)).toEqual([44, 48, 28, 100]);
    expect(furthest(way)).toBe(48);
  });

  it('never asks for more than the goal, nor grows without the rule', () => {
    expect(longKm(RIDE, 130, 8, knowledgeRules)).toBe(100);
    expect(longKm(RIDE, 40, 8, [])).toBe(40);
    expect(longKm(RIDE, 40, 0, knowledgeRules)).toBeUndefined();
  });

  it('trains for a trek with hikes', () => {
    expect(trainingFor({ activityTypeId: 'trekking' })).toBe('hiking');
    expect(leadsTo({ activityTypeId: 'trekking' }, 'day-hike')).toBe(true);
    expect(leadsTo({ activityTypeId: 'jogging' }, 'cycling')).toBe(false);
  });
});

describe('where the person stands', () => {
  it('starts with what they entered and goes on with what they did', () => {
    expect(lately([])).toEqual({ km: 40, pace: 3 });
    expect(lately([ride('2026-11-21', 60)])).toEqual({ km: 60, pace: 3 });
    // Nothing recent: the entry is older than the rule looks back, but the only thing known.
    expect(lately([], [], { ...RIDE, since: '2026-09-01' }).km).toBe(40);
    // Recent outings count more than an old entry.
    expect(lately([ride('2026-11-21', 20)], [], { ...RIDE, since: '2026-09-01' }).km).toBe(20);
  });

  it('looks back as far as the rule, leaves others and other sports out, and works out missing kilometres', () => {
    expect(
      lately([
        ride('2026-10-01', 90),
        ride('2026-11-20', 80, { profileId: 'q' }),
        ride('2026-11-19', 70, { activityTypeId: 'jogging' }),
        ride('2026-11-24', 75),
      ]).km,
    ).toBe(40);
    expect(lately([ride('2026-11-21', undefined)]).km).toBe(60);
  });

  it('counts a ride that is still planned, not one that was missed', () => {
    const s = (start: string): PlannedSession => ({
      id: start,
      profileId: 'p',
      activityTypeId: 'cycling',
      start: `${start}T10:00`,
      durationMin: 150,
      distanceKm: 50,
      why: { de: '', en: '' },
      status: 'accepted',
    });
    expect(lately([], [s('2026-11-21')]).km).toBe(50);
    expect(lately([], [s('2026-11-16')]).km).toBe(40);
  });
});

describe('saving a big goal', () => {
  let db: WeekbeatDB;
  let id: string;
  const today = '2026-11-20';
  const { activityTypeId, distanceKm, date, from } = RIDE;
  const goal = { activityTypeId, distanceKm, date, from };
  beforeEach(async () => {
    db = new WeekbeatDB(`big-goal-${Math.random()}`);
    const first = { name: 'A', lang: 'de', level: 'intermediate', goal: { kind: 'sessions', target: 3 } } as const;
    id = (await createHousehold(db, 'H', { ...first, sessionMin: 45 })).profile.id;
  });

  it('keeps it through export and import, and ends it without a trace', async () => {
    await setBigGoal(db, id, { ...goal, name: '  Seen  ' }, today);
    await importAll(db, await exportAll(db));
    expect((await db.profiles.get(id))!.bigGoal).toEqual({ ...RIDE, name: 'Seen' });
    await setBigGoal(db, id, undefined, today);
    expect(await db.profiles.get(id)).not.toHaveProperty('bigGoal');
  });

  it.each([
    ['distanceKm', { ...goal, distanceKm: Number.NaN }],
    ['bigGoalDate', { ...goal, date: today }],
    ['bigGoalDate', { ...goal, date: '2029-01-01' }],
    ['bigGoalDate', { ...goal, date: '' }],
    ['bigGoalFrom', { ...goal, from: { distanceKm: 0, durationMin: 30 } }],
    ['bigGoalFrom', { ...goal, from: { distanceKm: 10, durationMin: 30.5 } }],
    ['activity', { ...goal, activityTypeId: '' }],
  ])('names the field that does not work: %s', async (field, bad) => {
    await expect(setBigGoal(db, id, bad, today)).rejects.toMatchObject({ field });
  });
});
