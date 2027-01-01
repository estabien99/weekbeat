import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, Path, PathEnrollment, PathStepGoal, PracticeBlock } from '../model/types.ts';
import { WALK_RUN, runMinutes, walkRunOf, workoutTemplate } from '../workouts/index.ts';
import { profile } from '../planner/fixtures.ts';
import { ALL_PATHS, PATHS, pathById } from './catalogue.ts';
import {
  activeEnrollment,
  coopPartners,
  matchesDaysGoal,
  pathProgress,
  refresherOf,
  type PathInput,
} from './progress.ts';

describe('path catalogue', () => {
  it('has unique ids, both languages and only known rules', () => {
    const rules = new Set(knowledgeRules.map((r) => r.id));
    const activities = new Set(activityCatalogue.map((a) => a.id));
    const exercises = new Set(exerciseLibrary.map((e) => e.id));
    const categories = new Set(activityCatalogue.map((a) => a.category));
    expect(new Set(ALL_PATHS.map((p) => p.id)).size).toBe(ALL_PATHS.length);
    for (const p of ALL_PATHS) {
      expect(p.name.de && p.name.en && p.summary.de && p.summary.en).toBeTruthy();
      expect(new Set(p.steps.map((s) => s.id)).size).toBe(p.steps.length);
      for (const s of p.steps) {
        expect(s.title.de && s.title.en).toBeTruthy();
        expect(s.ruleIds.length).toBeGreaterThan(0);
        for (const id of s.ruleIds) expect(rules).toContain(id);
        if (s.goal.kind === 'days') {
          expect(s.goal.categories?.length || s.goal.minImpact || s.goal.activityIds?.length).toBeTruthy();
          for (const c of s.goal.categories ?? []) expect(categories).toContain(c);
          for (const a of s.goal.activityIds ?? []) expect(activities).toContain(a);
        }
        if (s.goal.kind === 'block') for (const e of s.goal.exerciseIds ?? []) expect(exercises).toContain(e);
        if (s.goal.kind === 'skill') expect(exercises).toContain(s.goal.exerciseId);
        if (s.goal.kind === 'micro') {
          expect(p.kind).toBe('micro');
          for (const a of s.goal.activityIds ?? []) expect(activities).toContain(a);
        }
      }
      if (p.kind === 'micro') for (const s of p.steps) expect(s.goal.kind).toBe('micro');
    }
  });

  it('gives every step of a plan workouts that count for it, never more than two days a week but for runs (#351)', () => {
    for (const p of PATHS.filter((x) => x.kind === 'plan'))
      for (const s of p.steps) {
        expect(s.minutes).toBeGreaterThan(0);
        if (s.goal.kind !== 'days') throw new Error('A plan has days');
        expect(s.goal.days).toBeLessThanOrEqual(s.runWeek ? 3 : 2);
        const workouts = s.workouts!.map((id) => workoutTemplate(id)!);
        // Something is there for people without any gear.
        expect(workouts.some((w) => !w.gear)).toBe(true);
        for (const w of workouts)
          expect(
            matchesDaysGoal(
              activityCatalogue.find((a) => a.id === w.activityTypeId)!,
              s.goal,
            ),
          ).toBe(true);
      }
  });

  it('takes the runs from the trial, one week per step (#354)', () => {
    const { steps } = pathById('plan-walk-run')!;
    const data = walkRunOf(WALK_RUN, knowledgeRules)!;
    expect(steps.map((s) => s.runWeek)).toEqual(data.weeks.map((_, i) => i + 1));
    for (const [i, s] of steps.entries()) {
      expect(s.goal).toMatchObject({ days: data.weeks[i]!.length });
      expect(s.minutes).toBe(Math.max(...data.weeks[i]!.map((r) => runMinutes(data, r))));
    }
    // Minutes of running per week, as the trial gives them.
    expect(data.weeks.map((w) => w.reduce((n, r) => n + r.runMin * r.times, 0))).toEqual([
      30, 36, 40, 51, 54, 69, 70, 90,
    ]);
  });

  it('gives the MTB path its own steps, not the strength basics again', () => {
    const steps = (id: string) => JSON.stringify(pathById(id)!.steps.map((s) => s.goal));
    expect(steps('mtb-balance')).not.toBe(steps('strength-basics'));
  });

  it('no longer offers the push-up path but still knows it (#177)', () => {
    expect(PATHS.some((p) => p.id === 'push-up-skill')).toBe(false);
    expect(pathById('push-up-skill')).toBeDefined();
  });

  it('walks the push-up path along the library’s harder variants', () => {
    const path = pathById('push-up-skill')!;
    const ids = path.steps.map((s) => (s.goal.kind === 'skill' ? s.goal.exerciseId : ''));
    for (const [i, id] of ids.slice(0, -1).entries()) {
      expect(exerciseLibrary.find((e) => e.id === id)?.harderId).toBe(ids[i + 1]);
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
    rules: knowledgeRules,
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
    expect(p.steps[0]!.thisWeek).toEqual({ done: 0, target: 1 });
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
    expect(p.steps[3]).toMatchObject({ weeksMet: 0, thisWeek: { done: 0, target: 2 } });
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
      rules: knowledgeRules,
      today: '2026-12-02',
    });
    expect(p.finished).toBe(true);
  });
});

// Paths 2 (#107): new goal kinds, co-op and the refresher. 2026-11-30 and 2026-12-07 are Mondays.
const onePath = (...goals: PathStepGoal[]): Path => ({
  id: 'test',
  name: { de: 'T', en: 'T' },
  summary: { de: 'T', en: 'T' },
  steps: goals.map((goal, i) => ({ id: `s${i}`, title: { de: 'x', en: 'x' }, goal, ruleIds: ['who-start-small'] })),
});
const entry = (over: Partial<LoggedActivity> & { start: string }): LoggedActivity => ({
  id: `${over.start}${over.activityTypeId ?? ''}${over.profileId ?? ''}${over.micro ? 'm' : ''}`,
  profileId: 'p-a',
  activityTypeId: 'brisk-walking', // 4.8 MET: moderate
  durationMin: 20,
  source: 'manual',
  ...over,
});
const runPath = (path: Path, logs: LoggedActivity[], today: string, over: Partial<PathInput> = {}) =>
  pathProgress({
    enrollment,
    path,
    profile: profile(),
    logs,
    catalogue: activityCatalogue,
    blocks: [],
    rules: knowledgeRules,
    today,
    ...over,
  });

describe('pathProgress: minutes goals', () => {
  const path = onePath({ kind: 'minutes', minutes: 150, weeks: 1 });

  it('counts moderate-equivalent minutes (vigorous double), micro sessions included, light ones not', () => {
    const logs = [
      entry({ start: '2026-11-25T18:00', durationMin: 120 }), // before the enrollment: ignored
      entry({ start: '2026-11-30T18:00', durationMin: 60 }), // moderate: 60
      entry({ start: '2026-12-01T18:00', activityTypeId: 'jogging', durationMin: 40 }), // vigorous: 80
      entry({ start: '2026-12-02T12:00', activityTypeId: 'yoga', durationMin: 30 }), // light: 0
    ];
    const short = runPath(path, logs, '2026-12-03');
    expect(short.steps[0]).toMatchObject({ state: 'now', thisWeek: { done: 140, target: 150 } });

    const micro = entry({ start: '2026-12-03T10:00', durationMin: 10, micro: true });
    expect(runPath(path, [...logs, micro], '2026-12-03').steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-03',
    });
  });

  it('filters by category when the goal names one', () => {
    const p = onePath({ kind: 'minutes', categories: ['endurance'], minutes: 60, weeks: 1 });
    const logs = [entry({ start: '2026-12-01T18:00', activityTypeId: 'mtb', durationMin: 90 })];
    expect(runPath(p, logs, '2026-12-02').steps[0]).toMatchObject({ state: 'now', thisWeek: { done: 0 } });
  });
});

describe('pathProgress: micro goals and micro sessions', () => {
  it('counts days with a micro session', () => {
    const path = onePath({ kind: 'micro', days: 3, weeks: 1 });
    const logs = [
      entry({ start: '2026-11-30T10:00', micro: true, durationMin: 3 }),
      entry({ start: '2026-11-30T15:00', micro: true, durationMin: 3 }), // same day
      entry({ start: '2026-12-01T18:00' }), // a session, not a micro session
      entry({ start: '2026-12-02T10:00', micro: true, durationMin: 5 }),
    ];
    expect(runPath(path, logs, '2026-12-02').steps[0]).toMatchObject({ state: 'now', thisWeek: { done: 2 } });
    const third = entry({ start: '2026-12-04T10:00', micro: true, durationMin: 2 });
    expect(runPath(path, [...logs, third], '2026-12-04').steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-04',
    });
  });

  it('counts only the named activities for a micro goal with activityIds', () => {
    const path = onePath({ kind: 'micro', activityIds: ['stair-climbing'], days: 1, weeks: 1 });
    const walk = entry({ start: '2026-11-30T10:00', activityTypeId: 'brisk-walking', micro: true, durationMin: 2 });
    expect(runPath(path, [walk], '2026-12-01').steps[0]!.state).toBe('now');
    const stairs = entry({ start: '2026-12-01T10:00', activityTypeId: 'stair-climbing', micro: true, durationMin: 2 });
    expect(runPath(path, [walk, stairs], '2026-12-01').steps[0]).toMatchObject({ state: 'done', doneOn: '2026-12-01' });
  });

  it('never counts a micro session toward a days goal', () => {
    const micro = entry({ start: '2026-11-30T10:00', activityTypeId: 'bodyweight-moderate', micro: true });
    expect(runPath(pathById('strength-basics')!, [micro], '2026-12-01').steps[0]!.state).toBe('now');
  });
});

describe('pathProgress: skill goals', () => {
  const path = onePath({ kind: 'skill', exerciseId: 'knee-push-up' });
  const block = (over: Partial<PracticeBlock>): PracticeBlock => ({ ...finished, exerciseId: 'knee-push-up', ...over });

  it('is met when a retest beats the block’s own start test', () => {
    const same = block({ id: 'b1', test: { on: '2026-12-01', reps: 8 }, retest: { on: '2026-12-15', reps: 8 } });
    const other = block({ id: 'b2', exerciseId: 'push-up', retest: { on: '2026-12-15', reps: 12 } });
    const early = block({ id: 'b3', startOn: '2026-11-20', retest: { on: '2026-12-02', reps: 12 } });
    expect(runPath(path, [], '2026-12-20', { blocks: [same, other, early] }).steps[0]!.state).toBe('now');

    const better = block({ id: 'b4', test: { on: '2026-12-01', reps: 8 }, retest: { on: '2026-12-16', reps: 9 } });
    expect(runPath(path, [], '2026-12-20', { blocks: [same, better] }).steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-16',
    });
  });
});

describe('pathProgress: harder variants, chosen exercises and activities', () => {
  const block = (over: Partial<PracticeBlock>): PracticeBlock => ({ ...finished, ...over });

  it('meets a skill step with a block of a harder variant along the harderId chain', () => {
    const path = onePath({ kind: 'skill', exerciseId: 'knee-push-up' });
    const harder = block({ id: 'h', exerciseId: 'decline-push-up' });
    const easier = block({ id: 'e', exerciseId: 'incline-push-up' });
    const wide = block({ id: 'w', exerciseId: 'wide-push-up' });
    const over = { exercises: exerciseLibrary };
    expect(runPath(path, [], '2026-12-20', { ...over, blocks: [easier, wide] }).steps[0]!.state).toBe('now');
    expect(runPath(path, [], '2026-12-20', { ...over, blocks: [harder] }).steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-02',
    });
  });

  it('meets a block step with exerciseIds only with one of those exercises', () => {
    const path = onePath({ kind: 'block', exerciseIds: ['glute-bridge'] });
    expect(runPath(path, [], '2026-12-20', { blocks: [finished] }).steps[0]!.state).toBe('now');
    const bridge = block({ id: 'g', exerciseId: 'glute-bridge', retest: { on: '2026-12-03', reps: 7 } });
    expect(runPath(path, [], '2026-12-20', { blocks: [finished, bridge] }).steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-03',
    });
  });

  it('meets a block step by its weeks as well, whichever comes first (#398)', () => {
    const path = onePath({
      kind: 'block',
      exerciseIds: ['glute-bridge'],
      or: { kind: 'days', categories: ['strength'], days: 1, weeks: 2 },
    });
    const one = entry({ start: '2026-12-01T18:00', activityTypeId: 'bodyweight-moderate' });
    const two = entry({ start: '2026-12-09T18:00', activityTypeId: 'bodyweight-moderate' });
    expect(runPath(path, [one], '2026-12-10').steps[0]).toMatchObject({
      state: 'now',
      weeksMet: 1,
      thisWeek: { done: 0, target: 1 },
    });
    expect(runPath(path, [one, two], '2026-12-10').steps[0]).toMatchObject({ state: 'done', doneOn: '2026-12-09' });
    const bridge = block({ id: 'g', exerciseId: 'glute-bridge', retest: { on: '2026-12-03', reps: 7 } });
    expect(runPath(path, [one, two], '2026-12-10', { blocks: [bridge] }).steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-03',
    });
  });

  it('counts only the named activities for a days goal with activityIds', () => {
    const path = onePath({ kind: 'days', activityIds: ['yoga'], days: 1, weeks: 1 });
    // Stretching is mobility too, but not yoga; a yoga day in the week before the enrollment does not count.
    const logs = [
      entry({ start: '2026-11-25T18:00', activityTypeId: 'yoga' }),
      entry({ start: '2026-12-01T18:00', activityTypeId: 'stretching' }),
    ];
    expect(runPath(path, logs, '2026-12-06').steps[0]!.state).toBe('now');
    const yoga = entry({ start: '2026-12-03T18:00', activityTypeId: 'yoga' });
    expect(runPath(path, [...logs, yoga], '2026-12-06').steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-03',
    });
  });
});

describe('pathProgress: co-op', () => {
  const path = onePath({ kind: 'days', categories: ['strength'], days: 1, weeks: 1 });
  const mine: PathEnrollment = { ...enrollment, coopId: 'c' };
  const theirs: PathEnrollment = { id: 'e-b', profileId: 'p-b', pathId: 'test', startedOn: '2026-11-30', coopId: 'c' };
  const partner = { enrollment: theirs, profile: profile({ id: 'p-b', name: 'B' }) };
  const strength = (who: string, start: string) => entry({ start, profileId: who, activityTypeId: 'weight-training' });

  it('meets a step when every member meets it, on the day the last one does', () => {
    const own = [strength('p-a', '2026-11-30T18:00')];
    const waiting = runPath(path, own, '2026-12-02', { enrollment: mine, partners: [partner] });
    expect(waiting.steps[0]).toMatchObject({ state: 'now', thisWeek: { done: 1, target: 1 } });

    const both = [...own, strength('p-b', '2026-12-02T07:00')];
    expect(runPath(path, both, '2026-12-02', { enrollment: mine, partners: [partner] }).steps[0]).toMatchObject({
      state: 'done',
      doneOn: '2026-12-02',
    });
  });

  it('finds the partners that still walk the path', () => {
    const left: PathEnrollment = { ...theirs, id: 'e-c', profileId: 'p-c', endedOn: '2026-12-01' };
    const solo: PathEnrollment = { ...theirs, id: 'e-d', profileId: 'p-d', coopId: undefined };
    const people = ['p-a', 'p-b', 'p-c', 'p-d'].map((id) => profile({ id }));
    expect(coopPartners(mine, [mine, theirs, left, solo], people).map((m) => m.enrollment.id)).toEqual(['e-b']);
    expect(coopPartners(enrollment, [enrollment, theirs], people)).toEqual([]);
  });
});

describe('refresherOf', () => {
  const path = onePath({ kind: 'days', categories: ['strength'], days: 1, weeks: 1 }, { kind: 'block' });
  const logs = [entry({ start: '2026-11-30T18:00', activityTypeId: 'weight-training' })];
  const input = (today: string, over: Partial<PathEnrollment> = {}): PathInput => ({
    enrollment: { ...enrollment, ...over },
    path,
    profile: profile(),
    logs,
    catalogue: activityCatalogue,
    blocks: [finished], // retest 2026-12-02 finishes the path
    rules: knowledgeRules,
    today,
  });
  const of = (i: PathInput) => refresherOf(i, pathProgress(i));

  it('offers the last weekly step once, from the week after the finish', () => {
    expect(of(input('2026-12-01'))).toBeUndefined(); // not finished yet
    expect(of(input('2026-12-06'))).toMatchObject({ step: { id: 's0' }, offered: false });
    expect(of(input('2026-12-07'))).toMatchObject({ step: { id: 's0' }, offered: true });
  });

  it('counts a started refresher from its start, also after the enrollment ended', () => {
    const started = { refresher: { stepId: 's0', startedOn: '2026-12-14' }, endedOn: '2026-12-10' };
    expect(of(input('2026-12-15', started))).toMatchObject({ offered: false, progress: { state: 'now' } });
    const again = entry({ start: '2026-12-16T18:00', activityTypeId: 'weight-training' });
    const i = { ...input('2026-12-17', started), logs: [...logs, again] };
    expect(of(i)).toMatchObject({ offered: false, progress: { state: 'done', doneOn: '2026-12-16' } });
  });
});

describe('activeEnrollment', () => {
  it('picks the active enrollment of a path kind', () => {
    const kinds: Record<string, Path['kind']> = { long: undefined, micro: 'micro' };
    const rows: PathEnrollment[] = [
      { id: 'old', profileId: 'p-a', pathId: 'long', startedOn: '2026-11-01', endedOn: '2026-11-29' },
      { id: 'l', profileId: 'p-a', pathId: 'long', startedOn: '2026-11-30' },
      { id: 'm', profileId: 'p-a', pathId: 'micro', startedOn: '2026-11-30' },
      { id: 'x', profileId: 'p-b', pathId: 'long', startedOn: '2026-11-30' },
    ];
    expect(activeEnrollment(rows, 'p-a', (id) => kinds[id])?.id).toBe('l');
    expect(activeEnrollment(rows, 'p-a', (id) => kinds[id], 'micro')?.id).toBe('m');
  });
});
