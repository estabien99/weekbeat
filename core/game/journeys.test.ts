import { describe, expect, it } from 'vitest';
import type { Exercise, Journey, JourneyRun, PracticeBlock, PracticeSet, PlannedSession } from '../model/types.ts';
import { focusRun, isMastered, isStuck, journeyProgress, skillTests, stepNow } from './journeys.ts';

const text = { de: 'x', en: 'x' };
const journey: Journey = {
  id: 'j',
  name: text,
  summary: text,
  area: 'strength',
  instrument: 'drums',
  ruleIds: [],
  finds: { unit: 'reps', exerciseId: 'extra', journeyId: 'k' },
  steps: [
    { id: 'prepare', exerciseId: 'rocks', goal: { kind: 'practise', days: 2 }, sound: text },
    { id: 'hold', exerciseId: 'plank', goal: { kind: 'beat' }, sound: text },
    { id: 'push', exerciseId: 'push-up', goal: { kind: 'beat' }, sound: text },
  ],
};
const exercises = [{ id: 'rocks' }, { id: 'plank', hold: true }, { id: 'push-up' }] as Exercise[];
const run = (over: Partial<JourneyRun> = {}): JourneyRun => ({
  id: 'r',
  profileId: 'p',
  journeyId: 'j',
  startedOn: '2026-11-02',
  ...over,
});
let n = 0;
const set = (day: string, exerciseId: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `s${++n}`,
  profileId: 'p',
  exerciseId,
  at: `${day}T10:00`,
  source: 'tap',
  ...over,
});
const held = (day: string, seconds: number) => set(day, 'plank', { test: true, seconds });
const progress = (sets: PracticeSet[], over: Partial<JourneyRun> = {}, blocks: PracticeBlock[] = []) =>
  journeyProgress({ journey, run: run(over), sets, blocks, exercises });
const states = (p: ReturnType<typeof progress>) => p.steps.map((s) => s.state);
const prepared = [set('2026-11-02', 'rocks'), set('2026-11-04', 'rocks')];

describe('journeyProgress', () => {
  it('starts on the first step', () => {
    const p = progress([]);
    expect(states(p)).toEqual(['now', 'next', 'next']);
    expect(p).toMatchObject({ current: 0, finished: false });
    expect(p.steps[0]!.days).toBe(0);
  });

  it('counts different days for a practise step, not sets, from the start on', () => {
    expect(
      progress([set('2026-11-01', 'rocks'), set('2026-11-02', 'rocks'), set('2026-11-02', 'rocks')]).steps[0],
    ).toMatchObject({
      state: 'now',
      days: 1,
    });
    expect(progress(prepared).steps[0]).toMatchObject({ state: 'done', doneOn: '2026-11-04' });
  });

  it('counts a finished workout with the exercise as a day, not a planned one or someone else’s (#177)', () => {
    const workout = (day: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
      id: day,
      profileId: 'p',
      activityTypeId: 'bodyweight-moderate',
      start: `${day}T18:00`,
      durationMin: 30,
      why: text,
      status: 'done',
      workout: { templateId: 'full-body', exerciseIds: ['push-up', 'rocks'] },
      ...over,
    });
    const first = (sessions: PlannedSession[]) =>
      journeyProgress({ journey, run: run(), sets: [set('2026-11-02', 'rocks')], sessions, exercises }).steps[0]!;
    expect(first([workout('2026-11-04')])).toMatchObject({ state: 'done', doneOn: '2026-11-04' });
    for (const other of [
      workout('2026-11-02'),
      workout('2026-11-01'),
      workout('2026-11-04', { status: 'accepted' }),
      workout('2026-11-04', { profileId: 'q' }),
      workout('2026-11-04', { workout: { templateId: 'full-body', exerciseIds: ['push-up'] } }),
    ]) {
      expect(first([other])).toMatchObject({ state: 'now', days: 1 });
    }
  });

  it('asks for a first test, then to beat it on a later day', () => {
    expect(progress(prepared).steps[1]!.toBeat).toBeUndefined();
    expect(progress([...prepared, held('2026-11-05', 30)]).steps[1]).toMatchObject({
      state: 'now',
      toBeat: { on: '2026-11-05', value: 30 },
    });
    // The same day does not count, and neither does an equal result.
    expect(progress([...prepared, held('2026-11-05', 30), held('2026-11-05', 40)]).steps[1]!.state).toBe('now');
    expect(progress([...prepared, held('2026-11-05', 30), held('2026-11-09', 30)]).steps[1]!.state).toBe('now');
    const p = progress([...prepared, held('2026-11-05', 30), held('2026-11-09', 31)]);
    expect(p.steps[1]).toMatchObject({ state: 'done', doneOn: '2026-11-09', best: { value: 31 } });
    expect(p.current).toBe(2);
  });

  it('takes the newest test from before the step opened as the one to beat', () => {
    const p = progress([held('2026-10-01', 50), held('2026-10-20', 20), ...prepared, held('2026-11-06', 25)]);
    expect(p.steps[1]).toMatchObject({ state: 'done', doneOn: '2026-11-06', best: { value: 50 } });
  });

  it('never goes back: a weaker later test changes nothing', () => {
    const done = [...prepared, held('2026-11-05', 30), held('2026-11-09', 31)];
    expect(states(progress([...done, held('2026-12-01', 5)]))).toEqual(['done', 'done', 'now']);
  });

  it('lets people skip what they can already do', () => {
    const p = progress([], { knownStepIds: ['prepare', 'hold'] });
    expect(states(p)).toEqual(['done', 'done', 'now']);
    expect(p.steps[0]).toMatchObject({ known: true });
    expect(p.steps[0]!.doneOn).toBeUndefined();
  });

  it('finishes when every step is met', () => {
    const p = progress([], { knownStepIds: ['prepare', 'hold', 'push'] });
    expect(p.finished).toBe(true);
    expect(p.current).toBeUndefined();
  });

  it('ignores other people and sets without a number', () => {
    const other = { ...held('2026-11-09', 90), profileId: 'q' };
    const plain = set('2026-11-08', 'plank');
    expect(progress([...prepared, held('2026-11-05', 30), other, plain]).steps[1]!.state).toBe('now');
  });

  const sat = (day: string, seconds: number) => set(day, 'plank', { seconds });

  it('takes the number of a set like a test: more on a later day opens the next step (#288)', () => {
    expect(progress([...prepared, sat('2026-11-05', 20)]).steps[1]).toMatchObject({
      state: 'now',
      toBeat: { on: '2026-11-05', value: 20 },
    });
    for (const more of [sat('2026-11-05', 30), sat('2026-11-08', 20)])
      expect(progress([...prepared, sat('2026-11-05', 20), more]).steps[1]!.state).toBe('now');
    expect(progress([...prepared, sat('2026-11-05', 20), sat('2026-11-08', 21)]).steps[1]).toMatchObject({
      state: 'done',
      doneOn: '2026-11-08',
      best: { value: 21 },
    });
  });

  it('asks to beat an earlier test, not a small set after it', () => {
    const p = progress([held('2026-10-01', 50), sat('2026-10-20', 5), ...prepared, sat('2026-11-06', 10)]);
    expect(p.steps[1]).toMatchObject({ state: 'now', toBeat: { value: 50 } });
  });

  it('keeps every step open that tests alone had opened', () => {
    // The large set from before the start would ask for more than the test that opened the step.
    const tests = [...prepared, held('2026-11-05', 30), held('2026-11-09', 31)];
    expect(states(progress([sat('2026-10-20', 90), ...tests]))).toEqual(['done', 'done', 'now']);
    expect(progress([sat('2026-10-20', 90), ...tests]).steps[1]).toMatchObject({
      doneOn: '2026-11-09',
      beat: { from: { value: 30 }, to: { value: 31 } },
    });
  });
});

describe('skillTests', () => {
  const block: PracticeBlock = {
    id: 'b',
    profileId: 'p',
    exerciseId: 'push-up',
    startOn: '2026-11-02',
    weeks: 2,
    weekdays: [1],
    setsPerDay: 2,
    test: { on: '2026-11-02', reps: 8 },
    retest: { on: '2026-11-15', reps: 11 },
  };

  it('counts tests of Übungsblöcke, oldest first', () => {
    const sets = [set('2026-11-10', 'push-up', { test: true, reps: 9 })];
    expect(skillTests('p', { id: 'push-up' }, sets, [block]).map((t) => t.value)).toEqual([8, 9, 11]);
  });

  it('reads seconds for holds and repetitions for everything else', () => {
    const sets = [held('2026-11-05', 30), set('2026-11-06', 'plank', { test: true, reps: 4 })];
    expect(skillTests('p', { id: 'plank', hold: true }, sets)).toEqual([{ on: '2026-11-05', value: 30 }]);
  });
});

describe('focusRun', () => {
  const other: Journey = { ...journey, id: 'k', steps: [{ ...journey.steps[2]!, id: 'only' }] };
  const focus = (runs: JourneyRun[], sets: PracticeSet[] = []) =>
    focusRun({ journeys: [journey, other], runs, sets, exercises })?.journey.id;
  const both = [run(), run({ id: 'r2', journeyId: 'k', startedOn: '2026-11-03' })];

  it('is nothing before the first journey and ignores journeys that no longer exist', () => {
    expect(focus([])).toBeUndefined();
    expect(focus([run({ journeyId: 'gone' })])).toBeUndefined();
  });

  it('takes the journey started last until another one is practised', () => {
    expect(focus(both)).toBe('k');
    expect(focus(both, [set('2026-11-05', 'rocks')])).toBe('j');
    expect(focus(both, [set('2026-11-05', 'rocks', { profileId: 'q' })])).toBe('k');
  });

  it('leaves out what rests', () => {
    expect(focus([both[0]!, { ...both[1]!, resting: true }])).toBe('j');
    expect(focus(both.map((r) => ({ ...r, resting: true })))).toBeUndefined();
  });

  it('prefers an open journey to a finished one', () => {
    const done = run({ id: 'r2', journeyId: 'k', startedOn: '2026-11-09', knownStepIds: ['only'] });
    expect(focus([run(), done])).toBe('j');
    expect(focus([done])).toBe('k');
  });
});

describe('a journey with a fork', () => {
  const step = (id: string, exerciseId: string) => ({ id, exerciseId, goal: { kind: 'beat' } as const, sound: text });
  const forked: Journey = {
    ...journey,
    steps: [journey.steps[1]!],
    fork: {
      rhythm: { pathId: 'strength-basics', stepId: 'two-weeks-two-days' },
      branches: [
        { id: 'left', name: text, summary: text, steps: [step('push', 'push-up')] },
        { id: 'right', name: text, summary: text, steps: [step('hang', 'hang')] },
      ],
    },
  };
  const library = [...exercises, { id: 'hang', hold: true } as Exercise];
  const go = (over: Partial<JourneyRun>, sets: PracticeSet[] = []) =>
    journeyProgress({ journey: forked, run: run(over), sets, exercises: library });
  const skill = [held('2026-11-03', 20), held('2026-11-05', 25)];

  it('stops at the fork once the skill is there, without being finished', () => {
    expect(go({}).atFork).toBeUndefined();
    const p = go({}, skill);
    expect(states(p)).toEqual(['done']);
    expect(p).toMatchObject({ atFork: true, finished: false });
    expect(p.current).toBeUndefined();
  });

  it('goes on along the direction taken and finishes there', () => {
    const p = go({ branchId: 'right' }, skill);
    expect(states(p)).toEqual(['done', 'now']);
    expect(p).toMatchObject({ current: 1, branch: { id: 'right' } });
    const reps = (day: string, n: number) => set(day, 'push-up', { test: true, reps: n });
    const left = [...skill, reps('2026-11-06', 5), reps('2026-11-08', 6)];
    expect(go({ branchId: 'left' }, left).finished).toBe(true);
    // Changing direction and back loses nothing.
    expect(states(go({ branchId: 'right' }, left))).toEqual(['done', 'now']);
    expect(go({ branchId: 'left' }, left).finished).toBe(true);
  });

  it('keeps a direction open that the person already knew a step of', () => {
    expect(go({ knownStepIds: ['hold', 'push'] })).toMatchObject({ branch: { id: 'left' }, finished: true });
  });

  it('stays at the fork when the direction no longer exists', () => {
    expect(go({ branchId: 'gone' }, skill).atFork).toBe(true);
  });

  it('is in focus while it waits at the fork', () => {
    const f = focusRun({ journeys: [forked], runs: [run()], sets: skill, exercises: library });
    expect(f?.progress.atFork).toBe(true);
  });
});

describe('a beaten test', () => {
  it('is kept with the one before it', () => {
    const hold: Journey = { ...journey, steps: [journey.steps[1]!] };
    const sets = [held('2026-11-03', 20), held('2026-11-05', 25), held('2026-11-09', 40)];
    const [done] = journeyProgress({ journey: hold, run: run(), sets, exercises }).steps;
    expect(done!.beat).toEqual({ from: { on: '2026-11-03', value: 20 }, to: { on: '2026-11-05', value: 25 } });
  });
});

describe('the person’s own number for the skill (#372)', () => {
  const learned = [
    ...prepared,
    held('2026-11-05', 20),
    held('2026-11-06', 30),
    set('2026-11-07', 'push-up', { reps: 1 }),
    set('2026-11-09', 'push-up', { reps: 3 }),
  ];

  it('keeps the skill open until it is reached, and takes no step back', () => {
    const p = progress(learned, { mark: 10 });
    expect(p).toMatchObject({ finished: true, skillAt: 2, mark: { value: 10, best: { value: 3 }, reached: false } });
    expect([isMastered(p), stepNow(p)?.step.id]).toEqual([false, 'push']);
    const there = progress([...learned, set('2026-11-20', 'push-up', { reps: 10 })], { mark: 10 });
    expect([isMastered(there), stepNow(there)]).toEqual([true, undefined]);
  });

  it('asks for nothing more without one', () => {
    const p = progress(learned);
    expect(p.mark).toBeUndefined();
    expect([isMastered(p), stepNow(p)]).toEqual([true, undefined]);
    expect(isMastered(progress(prepared))).toBe(false);
  });

  it('is not reached by an early step of the way', () => {
    const p = progress(prepared, { mark: 1 });
    expect([isMastered(p), stepNow(p)?.step.id]).toEqual([false, 'hold']);
  });

  it('keeps the skill in focus before one that is over', () => {
    const other = { ...journey, id: 'k', steps: [{ ...journey.steps[0]!, exerciseId: 'bridge' }] };
    const runs = [run({ mark: 10 }), run({ id: 'r2', journeyId: 'k' })];
    const late = [set('2026-11-21', 'bridge'), set('2026-11-22', 'bridge')];
    const focus = focusRun({ journeys: [journey, other], runs, sets: [...learned, ...late], exercises });
    expect(focus?.run.id).toBe('r');
  });
});

describe('a step that does not move on (#372)', () => {
  it('counts the days since the number to beat, not the sets', () => {
    const days = (...on: string[]) => progress([...prepared, ...on.map((d) => held(d, 20))]).steps[1]!;
    expect(days('2026-11-05').tries).toBeUndefined();
    expect(isStuck(days('2026-11-05', '2026-11-06', '2026-11-06', '2026-11-08'))).toBe(false);
    const stuck = days('2026-11-05', '2026-11-06', '2026-11-08', '2026-11-10');
    expect([stuck.tries, isStuck(stuck)]).toEqual([3, true]);
  });
});
