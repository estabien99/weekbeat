import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { profile } from '../planner/fixtures.ts';
import { gameGoals, lessOf } from './remix.ts';
import { breakSince, restartWeeks, startRestart } from './restart.ts';
import { WeekbeatDB } from './db.ts';
import { validateRows } from './validate.ts';
import type { Profile } from './types.ts';

const own = (over: Partial<Profile> = {}) => profile({ goals: [{ kind: 'sessions', target: 4 }], ...over });
const on = (...days: string[]) => days.map((d) => ({ profileId: 'p-a', start: `${d}T18:00` }));
const habit = ['2026-11-02', '2026-11-04', '2026-11-06'];

describe('a gentle restart after a break (#230)', () => {
  it('is offered from two weeks without a session on', () => {
    expect(breakSince(own(), on(...habit), '2026-11-19')).toBeUndefined();
    expect(breakSince(own(), on(...habit), '2026-11-20')).toBe('2026-11-06');
    expect(breakSince(own(), on(...habit), '2027-03-01')).toBe('2026-11-06');
  });

  it('stays for the week after the first session back, not longer', () => {
    const logs = on(...habit, '2026-11-24', '2026-11-26');
    expect(breakSince(own(), logs, '2026-11-24')).toBe('2026-11-06');
    expect(breakSince(own(), logs, '2026-11-30')).toBe('2026-11-06');
    expect(breakSince(own(), logs, '2026-12-01')).toBeUndefined();
  });

  it('needs a habit to come back to; other people and short breaks say nothing', () => {
    expect(breakSince(own(), [], '2026-11-30')).toBeUndefined();
    expect(breakSince(own(), on('2026-11-02', '2026-11-04'), '2026-11-30')).toBeUndefined();
    const other = on(...habit).map((l) => ({ ...l, profileId: 'p-b' }));
    expect(breakSince(own(), other, '2026-11-30')).toBeUndefined();
    const micro = { profileId: 'p-a', start: '2026-11-18T10:00', micro: true as const };
    expect(breakSince(own(), [...on(...habit), micro], '2026-11-20')).toBe('2026-11-06');
  });

  it('is not offered while the plan rests, when it was chosen already, or when there is nothing to make smaller', () => {
    const at = (over: Partial<Profile>) => breakSince(own(over), on(...habit), '2026-11-25');
    expect(at({ pausedUntil: '2026-11-29' })).toBeUndefined();
    expect(at({ health: { checkedOn: '2026-11-20', flagged: true } })).toBeUndefined();
    expect(at({ otherWeeks: [{ week: '2026-11-23', days: [], lighter: true }] })).toBeUndefined();
    expect(at({ otherWeeks: [{ week: '2026-11-16', days: [], lighter: 'some' }] })).toBeUndefined();
    // Smaller weeks from before the break don't count.
    expect(at({ otherWeeks: [{ week: '2026-11-02', days: [], lighter: 'some' }] })).toBe('2026-11-06');
    expect(at({ goals: [{ kind: 'sessions', target: 1 }] })).toBeUndefined();
  });

  it('has a whole small week, also when it starts late in one', () => {
    // 2026-11-23 is a Monday.
    const small = [
      { week: '2026-11-23', lighter: true },
      { week: '2026-11-30', lighter: 'some' },
    ];
    expect(restartWeeks('2026-11-23')).toEqual(small);
    expect(restartWeeks('2026-11-25')).toEqual(small);
    expect(restartWeeks('2026-11-26')).toEqual([
      { week: '2026-11-23', lighter: true },
      { week: '2026-11-30', lighter: true },
      { week: '2026-12-07', lighter: 'some' },
    ]);
  });

  it('never makes a goal bigger, and keeps minutes round', () => {
    expect([1, 2, 3, 4, 5].map((target) => lessOf({ kind: 'sessions', target }, 'some').target)).toEqual([
      1, 2, 3, 3, 4,
    ]);
    expect(lessOf({ kind: 'minutes', target: 150 }, 'some').target).toBe(115);
    expect(lessOf({ kind: 'minutes', target: 3 }, 'some').target).toBe(3);
  });

  it('is saved week by week and keeps what else was said about a week', async () => {
    const db = new WeekbeatDB('restart-test');
    const days = [{ day: 2 as const, windows: [] }];
    await db.profiles.add(own({ otherWeeks: [{ week: '2026-11-30', days }] }));
    await startRestart(db, 'p-a', '2026-11-23');
    const p = (await db.profiles.get('p-a'))!;
    expect(p.otherWeeks).toEqual([
      { week: '2026-11-23', days: [], lighter: true },
      { week: '2026-11-30', days, lighter: 'some' },
    ]);
    expect(validateRows('profiles', [p])).toBeNull();
    const wrong = { ...p, otherWeeks: [{ week: '2026-11-23', days: [], lighter: 'much' }] };
    expect(validateRows('profiles', [wrong])).toMatch(/lighter/);
    const targets = ['2026-11-23', '2026-11-30', '2026-12-07'].map((w) => gameGoals(p, w)[0]![0]!.target);
    expect(targets).toEqual([2, 3, 4]);
    expect(p.goals).toEqual([{ kind: 'sessions', target: 4 }]);
    // Three quarters of three is three: that week is as usual and is not called smaller.
    await db.profiles.put(own({ goals: [{ kind: 'sessions', target: 3 }] }));
    await startRestart(db, 'p-a', '2026-11-23');
    const three = (await db.profiles.get('p-a'))!;
    expect(three.otherWeeks).toEqual([{ week: '2026-11-23', days: [], lighter: true }]);
    expect(breakSince(three, on(...habit, '2026-11-26'), '2026-11-30')).toBeUndefined();
    await expect(startRestart(db, 'nobody', '2026-11-23')).rejects.toThrow('Unknown profile');
    await db.delete();
  });
});
