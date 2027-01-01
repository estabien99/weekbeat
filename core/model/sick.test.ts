import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { pausePeriods } from '../game/state.ts';
import { planWeek } from '../planner/index.ts';
import { input, profile } from '../planner/fixtures.ts';
import { WeekbeatDB } from './db.ts';
import { isPaused } from './health.ts';
import { lighterWeek } from './remix.ts';
import { endSick, sickEnded, sickReturn, startSick, undoSick } from './sick.ts';
import { validateRows } from './validate.ts';

// 2026-11-16 is a Monday.
const MON = '2026-11-16';
const THU = '2026-11-19';
const person = profile({ goals: [{ kind: 'sessions', target: 3 }] });
const sick = { ...person, sickSince: MON };

describe('sick mode', () => {
  it('rests with no end: paused on any later day, and the game skips it', () => {
    expect(isPaused(sick, '2027-03-01')).toBe(true);
    expect(pausePeriods(sick, THU)).toContainEqual({ from: MON, to: '9999-12-31' });
  });

  it('plans nothing and says why', () => {
    expect(planWeek(input({ profiles: [person] })).proposals.length).toBeGreaterThan(0);
    const plan = planWeek(input({ profiles: [sick] }));
    expect(plan.proposals).toEqual([]);
    expect(plan.notes.map((n) => n.kind)).toEqual(['paused']);
  });

  it('waits the days of rest, counted from the day the person felt well', () => {
    expect(sickReturn(sick, THU, THU, 2).first).toBe('2026-11-21');
    expect(sickReturn(sick, THU, '2026-11-18', 2).first).toBe('2026-11-20');
    expect(sickReturn(sick, THU, '2026-11-17', 2).first).toBe(THU);
    // Never before the illness, never in the past.
    expect(sickReturn({ sickSince: THU }, THU, MON, 2).first).toBe('2026-11-21');
    expect(sickReturn(sick, '2026-11-30', '2026-11-17', 2).first).toBe('2026-11-30');
  });

  it('makes the next week smaller after a short illness, and more weeks after a long one', () => {
    expect(sickReturn(sick, THU, THU, 2).weeks).toEqual([
      { week: MON, lighter: true },
      { week: '2026-11-23', lighter: true },
    ]);
    expect(sickReturn(sick, '2026-11-20', '2026-11-22', 1).weeks).toEqual([{ week: '2026-11-23', lighter: true }]);
    expect(sickReturn(sick, '2026-12-04', '2026-12-04', 2).weeks.at(-1)).toEqual({
      week: '2026-12-14',
      lighter: 'some',
    });
  });

  it('keeps a pause without a reason, so past weeks stay as they were', () => {
    const back = { ...sick, ...sickEnded(sick, THU, sickReturn(sick, THU, THU, 2)) };
    expect(back.sickSince).toBeUndefined();
    expect(back.pauses).toEqual([{ from: MON, to: '2026-11-20' }]);
    expect(back.pausedUntil).toBe('2026-11-20');
    expect(isPaused(back, '2026-11-20')).toBe(true);
    expect(isPaused(back, '2026-11-21')).toBe(false);
    expect(lighterWeek(back, '2026-11-23')).toBe(true);
    expect(lighterWeek(back, '2026-11-30')).toBeUndefined();
  });

  it('goes straight back when the person decides alone', () => {
    const own = { ...sick, ...sickEnded(sick, THU) };
    expect(own.pauses).toEqual([{ from: MON, to: '2026-11-18' }]);
    expect(isPaused(own, THU)).toBe(false);
    expect(own.otherWeeks).toBeUndefined();
    // On the first day there is nothing to keep.
    expect(sickEnded(sick, MON).pauses).toEqual([]);
    expect(sickEnded(person, MON)).toEqual({});
  });

  it('leaves a longer pause alone', () => {
    const away = { ...sick, pausedUntil: '2026-12-06', pauses: [{ from: MON, to: '2026-12-06' }] };
    const back = { ...away, ...sickEnded(away, THU, sickReturn(away, THU, THU, 2)) };
    expect(back.pausedUntil).toBe('2026-12-06');
  });

  it('is stored, kept on a second tap, undone and ended', async () => {
    const db = new WeekbeatDB('sick');
    await db.profiles.add(person);
    await startSick(db, person.id, MON);
    await startSick(db, person.id, THU);
    const row = (await db.profiles.get(person.id))!;
    expect(row.sickSince).toBe(MON);
    expect(validateRows('profiles', [row])).toBeNull();
    await undoSick(db, person.id);
    expect(await db.profiles.get(person.id)).toEqual(person);
    await startSick(db, person.id, MON);
    await endSick(db, person.id, THU);
    expect('sickSince' in (await db.profiles.get(person.id))!).toBe(false);
    await expect(startSick(db, 'nobody', MON)).rejects.toThrow();
  });
});
