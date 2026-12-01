import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { profile } from '../planner/fixtures.ts';
import type { PracticeBlock, PracticeSet } from '../model/types.ts';
import { blockProgress, practiceDose, practiceUsable } from './index.ts';

const ex = (id: string) => exerciseLibrary.find((e) => e.id === id)!;

// 2026-11-30 is a Monday (date -d 2026-11-30 +%A).
const block: PracticeBlock = {
  id: 'b',
  profileId: 'p-a',
  exerciseId: 'push-up',
  startOn: '2026-11-30',
  weeks: 2,
  weekdays: [1, 3, 5],
  setsPerDay: 3,
  test: { on: '2026-11-30', reps: 8 },
};
const set = (at: string, blockId = 'b'): PracticeSet => ({
  id: at + blockId,
  blockId,
  profileId: 'p-a',
  at,
  source: 'tap',
});

describe('practiceDose', () => {
  it('uses the sourced sets and keeps repetitions in reserve', () => {
    const dose = practiceDose(ex('push-up'), 8, knowledgeRules)!;
    expect(dose.sets).toEqual({ min: 2, max: 3 });
    expect(dose.reps).toEqual({ min: 5, max: 6 });
    expect(dose.tooHard).toBe(false);
    expect(dose.ruleIds).toEqual(expect.arrayContaining(['acsm-sets-per-exercise', 'acsm-effort-reps-in-reserve']));
  });

  it('offers the easier variant when no repetition is left with the reserve kept', () => {
    expect(practiceDose(ex('push-up'), 2, knowledgeRules)).toMatchObject({ tooHard: true, reps: { min: 1, max: 1 } });
    expect(practiceDose(ex('push-up'), 3, knowledgeRules)).toMatchObject({ tooHard: false, reps: { min: 1, max: 1 } });
  });

  it('leaves out holds and exercises without a dose rule', () => {
    expect(practiceUsable(ex('plank'), knowledgeRules)).toBe(false);
    expect(practiceDose(ex('wall-sit'), 30, knowledgeRules)).toBeUndefined();
    expect(practiceUsable(ex('push-up'), [])).toBe(false);
  });
});

describe('blockProgress', () => {
  it('counts practice days with all sets done; a missed day only is not done', () => {
    const sets = [
      set('2026-11-30T08:00'),
      set('2026-11-30T12:00'),
      set('2026-11-30T18:00'),
      set('2026-12-02T08:00'),
      set('2026-12-02T08:00', 'other'),
    ];
    const p = blockProgress(block, sets, profile(), '2026-12-02');
    expect(p.days.map((d) => d.date)).toEqual([
      '2026-11-30',
      '2026-12-02',
      '2026-12-04',
      '2026-12-07',
      '2026-12-09',
      '2026-12-11',
    ]);
    expect(p.plannedDays).toBe(6);
    expect(p.doneDays).toBe(1);
    expect(p.today).toEqual({ sets: 1, target: 3, paused: false });
    expect(p.retestDue).toBe(false);
  });

  it('drops paused days from the count', () => {
    const paused = profile({ pauses: [{ from: '2026-12-07', to: '2026-12-13' }] });
    const p = blockProgress(block, [], paused, '2026-12-14');
    expect(p.plannedDays).toBe(3);
    expect(p.days.filter((d) => d.paused).map((d) => d.date)).toEqual(['2026-12-07', '2026-12-09', '2026-12-11']);
  });

  it('asks for the retest after the last day, not after an early end', () => {
    expect(blockProgress(block, [], profile(), '2026-12-13').retestDue).toBe(true);
    expect(blockProgress({ ...block, endedOn: '2026-12-02' }, [], profile(), '2026-12-13').retestDue).toBe(false);
    const done = blockProgress({ ...block, retest: { on: '2026-12-14', reps: 11 } }, [], profile(), '2026-12-14');
    expect(done).toMatchObject({ retestDue: false, change: 3 });
    expect(done.today).toBeUndefined();
  });

  it('has no today on a rest day', () => {
    expect(blockProgress(block, [], profile(), '2026-12-01').today).toBeUndefined();
  });
});
