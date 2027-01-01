import { describe, expect, it } from 'vitest';
import { sickRestDays, sickReturn, type PlannedSession } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { knowledgeRules } from '../knowledge/index.ts';
import { beyondReturn, returnWeeks, wellChoices } from './sick.ts';

const MON = '2026-11-16';
const THU = '2026-11-19';
const sick = { ...profile({ goals: [{ kind: 'sessions', target: 3 }] }), sickSince: MON };
const session = (day: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: day,
  profileId: sick.id,
  start: `${day}T18:00`,
  activityTypeId: 'yoga',
  durationMin: 45,
  why: { de: 'Passt.', en: 'Fits.' },
  status: 'accepted',
  ...over,
});

describe('the way back from sick mode', () => {
  it('takes its days of rest from the knowledge base, inside the sourced range', () => {
    expect(sickRestDays(knowledgeRules)).toBe(2);
    const rule = knowledgeRules.find((r) => r.part === 'sick')!;
    expect(rule.data.restDays.suggested).toBeGreaterThanOrEqual(rule.data.restDays.min);
    expect(rule.data.restDays.suggested).toBeLessThanOrEqual(rule.data.restDays.max);
    expect(sickRestDays([])).toBe(0);
  });

  it('offers no day before the illness', () => {
    expect(wellChoices(MON, MON, 2)).toEqual([MON]);
    expect(wellChoices(MON, THU, 2)).toEqual([THU, '2026-11-18', '2026-11-17']);
  });

  it('names the smaller week, and not a week that is nearly over', () => {
    const back = sickReturn(sick, THU, THU, 2);
    expect(returnWeeks(sick, back)).toEqual([{ week: '2026-11-23', lighter: true, sessions: 2, usual: 3 }]);
    // One session a week cannot get smaller.
    const one = { ...sick, goals: [{ kind: 'sessions' as const, target: 1 }] };
    expect(returnWeeks(one, back)).toEqual([]);
    const minutes = { ...sick, goals: [{ kind: 'minutes' as const, target: 150 }] };
    expect(returnWeeks(minutes, back)).toMatchObject([{ week: '2026-11-23', sessions: undefined }]);
  });

  it('suggests to drop hard sessions and those beyond the smaller week, never a date', () => {
    const back = sickReturn(sick, THU, THU, 2);
    const coming = [
      session('2026-11-21'),
      session('2026-11-23'),
      session('2026-11-24', { activityTypeId: 'hiit' }),
      session('2026-11-25'),
      session('2026-11-27'),
      session('2026-11-28', { meet: { with: 'Sam' } }),
    ];
    expect(beyondReturn(sick, back, [], coming)).toEqual(['2026-11-24', '2026-11-25', '2026-11-27']);
    const minutes = { ...sick, goals: [{ kind: 'minutes' as const, target: 150 }] };
    expect(beyondReturn(minutes, back, [], coming)).toEqual(['2026-11-24']);
  });
});
