import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, PathEnrollment, PracticeBlock } from '../model/types.ts';
import { profile } from '../planner/fixtures.ts';
import { PATHS, pathById } from './catalogue.ts';
import { pathProgress } from './progress.ts';

describe('path catalogue', () => {
  it('has unique ids, both languages and only known rules', () => {
    const rules = new Set(knowledgeRules.map((r) => r.id));
    const categories = new Set(activityCatalogue.map((a) => a.category));
    expect(new Set(PATHS.map((p) => p.id)).size).toBe(PATHS.length);
    for (const p of PATHS) {
      expect(p.name.de && p.name.en && p.summary.de && p.summary.en).toBeTruthy();
      expect(new Set(p.steps.map((s) => s.id)).size).toBe(p.steps.length);
      for (const s of p.steps) {
        expect(s.title.de && s.title.en).toBeTruthy();
        expect(s.ruleIds.length).toBeGreaterThan(0);
        for (const id of s.ruleIds) expect(rules).toContain(id);
        if (s.goal.kind === 'days') {
          expect(s.goal.categories?.length || s.goal.minImpact).toBeTruthy();
          for (const c of s.goal.categories ?? []) expect(categories).toContain(c);
        }
      }
    }
  });
});

// 2026-11-30 and 2026-12-07 are Mondays (date -d … +%A).
const enrollment: PathEnrollment = { id: 'e', profileId: 'p-a', pathId: 'strength-basics', startedOn: '2026-11-30' };
const log = (start: string, activityTypeId = 'bodyweight-moderate'): LoggedActivity => ({
  id: start + activityTypeId,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin: 20,
  source: 'manual',
});
const run = (logs: LoggedActivity[], today: string, blocks: PracticeBlock[] = [], over = {}) =>
  pathProgress({
    enrollment,
    path: pathById('strength-basics')!,
    profile: profile(over),
    logs,
    catalogue: activityCatalogue,
    blocks,
    today,
  });
const finished: PracticeBlock = {
  id: 'b',
  profileId: 'p-a',
  exerciseId: 'push-up',
  startOn: '2026-12-01',
  weeks: 2,
  weekdays: [1, 3, 5],
  setsPerDay: 2,
  test: { on: '2026-12-01', reps: 8 },
  retest: { on: '2026-12-02', reps: 9 },
};

describe('pathProgress', () => {
  it('starts on the first step with nothing logged', () => {
    const p = run([], '2026-12-01');
    expect(p.current).toBe(0);
    expect(p.steps.map((s) => s.state)).toEqual(['now', 'next', 'next', 'next']);
    expect(p.steps[0]!.thisWeek).toEqual({ days: 0, target: 1 });
  });

  it('meets steps in order from logs and blocks', () => {
    const logs = [
      log('2026-11-30T18:00'),
      log('2026-12-01T18:00', 'mtb'), // not strength
      log('2026-12-03T18:00'),
      log('2026-12-05T10:00', 'weight-training'),
    ];
    const p = run(logs, '2026-12-05', [finished]);
    expect(p.steps.map((s) => [s.state, s.doneOn])).toEqual([
      ['done', '2026-11-30'],
      ['done', '2026-12-02'],
      ['done', '2026-12-05'],
      ['now', undefined],
    ]);
    expect(p.steps[3]).toMatchObject({ weeksMet: 0, thisWeek: { days: 0, target: 2 } });
  });

  it('counts weeks met, not in a row: a missed week loses nothing', () => {
    const logs = [
      log('2026-11-30T18:00'),
      log('2026-12-03T18:00'),
      log('2026-12-04T18:00'),
      // week of 07.12.: one day only
      log('2026-12-08T18:00'),
      log('2026-12-14T18:00'),
      log('2026-12-16T18:00'),
      log('2026-12-22T18:00'),
      log('2026-12-23T18:00'),
    ];
    const p = run(logs, '2026-12-23', [finished]);
    expect(p.steps[3]).toMatchObject({ state: 'done', doneOn: '2026-12-23', weeksMet: 2 });
    expect(p.finished).toBe(true);
    expect(p.current).toBeUndefined();
  });

  it('does not count paused days or days before the start', () => {
    const logs = [log('2026-11-29T18:00'), log('2026-12-01T18:00')];
    expect(run(logs, '2026-12-02', [], { pauses: [{ from: '2026-12-01', to: '2026-12-01' }] }).current).toBe(0);
    expect(run(logs, '2026-12-02').current).toBe(1);
  });

  it('matches a step by impact as well as by category', () => {
    const impact = {
      ...pathById('strength-basics')!,
      steps: [
        {
          id: 'i',
          title: { de: 'x', en: 'x' },
          goal: { kind: 'days' as const, minImpact: 'medium' as const, days: 1, weeks: 1 },
          ruleIds: ['complement-cycling-bone'],
        },
      ],
    };
    const p = pathProgress({
      enrollment,
      path: impact,
      profile: profile(),
      logs: [log('2026-12-01T07:00', 'jogging')],
      catalogue: activityCatalogue,
      blocks: [],
      today: '2026-12-02',
    });
    expect(p.finished).toBe(true);
  });
});
