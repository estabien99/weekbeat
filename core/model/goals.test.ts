import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { WeekbeatDB, exportAll, importAll } from './db.ts';
import { goalsChanged, goalsOfWeek } from './goals.ts';
import { createHousehold, updateProfile } from './repo.ts';
import type { WeeklyGoal } from './types.ts';

// Mondays: 2026-11-16, 2026-11-23, 2026-11-30 (date -d … +%A).
const g = (target: number): WeeklyGoal[] => [{ kind: 'sessions', target }];

describe('goal history (#190)', () => {
  it('keeps the goal of the weeks before a change; the week of the change knows both', () => {
    const p = { goals: g(4), goalHistory: goalsChanged({ goals: g(3) }, g(4), '2026-11-25') };
    expect(p.goalHistory).toEqual([{ week: '2026-11-23', before: g(3) }]);
    expect(goalsOfWeek(p, '2026-11-16')).toEqual([g(3)]);
    expect(goalsOfWeek(p, '2026-11-23')).toEqual([g(4), g(3)]);
    expect(goalsOfWeek(p, '2026-11-30')).toEqual([g(4)]);
  });

  it('keeps the goal a week started with when it changes twice, and nothing when it stays', () => {
    const once = goalsChanged({ goals: g(3) }, g(4), '2026-11-24');
    expect(goalsChanged({ goals: g(4), goalHistory: once }, g(5), '2026-11-25')).toEqual(once);
    expect(goalsChanged({ goals: g(3) }, g(3), '2026-11-25')).toBeUndefined();
  });

  it('follows several changes', () => {
    const goalHistory = [
      { week: '2026-11-16', before: g(2) },
      { week: '2026-11-30', before: g(3) },
    ];
    const p = { goals: g(4), goalHistory };
    expect(goalsOfWeek(p, '2026-11-09')).toEqual([g(2)]);
    expect(goalsOfWeek(p, '2026-11-16')).toEqual([g(3), g(2)]);
    expect(goalsOfWeek(p, '2026-11-23')).toEqual([g(3)]);
    expect(goalsOfWeek(p, '2026-12-07')).toEqual([g(4)]);
  });
});

describe('storing it', () => {
  const db = new WeekbeatDB('goals-test');
  afterEach(() => db.delete());

  it('is written with the profile and survives export and import', async () => {
    const first = { name: 'A', lang: 'de', level: 'beginner', goal: g(3)[0]! } as const;
    const { profile } = await createHousehold(db, 'H', first);
    await updateProfile(db, profile.id, { ...first, name: 'B' }, '2026-11-25');
    expect((await db.profiles.get(profile.id))!.goalHistory).toBeUndefined();
    await updateProfile(db, profile.id, { ...first, goal: g(4)[0]! }, '2026-11-25');
    const stored = [{ week: '2026-11-23', before: g(3) }];
    expect((await db.profiles.get(profile.id))!.goalHistory).toEqual(stored);
    await importAll(db, await exportAll(db));
    expect((await db.profiles.get(profile.id))!.goalHistory).toEqual(stored);
  });
});
