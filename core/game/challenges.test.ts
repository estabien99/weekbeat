import { describe, expect, it } from 'vitest';
import type { Exercise, Journey, JourneyRun, PracticeSet } from '../model/types.ts';
import { challengeBadges, journeyChallenges } from './challenges.ts';
import { journeyProgress } from './journeys.ts';

const text = { de: 'x', en: 'x' };
const step = (id: string): Journey['steps'][number] => ({ id, exerciseId: id, goal: { kind: 'beat' }, sound: text });
const journey: Journey = {
  id: 'j',
  name: text,
  summary: text,
  area: 'strength',
  instrument: 'bass',
  ruleIds: [],
  steps: [step('push')],
  finds: { unit: 'reps', exerciseId: 'extra', journeyId: 'k' },
};
const stretch: Journey = {
  ...journey,
  id: 's',
  steps: [step('a'), step('b')],
  finds: { ...journey.finds, unit: 'days' },
};
const exercises = [
  { id: 'push', equipment: ['none'] },
  { id: 'easy', variantOf: 'push', equipment: ['none'] },
  { id: 'a', equipment: ['none'] },
  { id: 'b', equipment: ['none'] },
  { id: 'swim', equipment: ['pool'] },
] as Exercise[];
const run = (over: Partial<JourneyRun> = {}): JourneyRun => ({
  id: 'r',
  profileId: 'p',
  journeyId: 'j',
  startedOn: '2026-11-01',
  knownStepIds: ['push', 'a', 'b'],
  ...over,
});
const day = (i: number) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
const set = (i: number, reps?: number, exerciseId = 'push'): PracticeSet => ({
  id: `${i}${reps}${exerciseId}`,
  profileId: 'p',
  exerciseId,
  at: `${day(i)}T10:00`,
  source: 'tap',
  ...(reps ? { reps } : {}),
});
const of = (sets: PracticeSet[], today: number, r = run(), j = journey) =>
  journeyChallenges({
    journey: j,
    run: r,
    progress: journeyProgress({ journey: j, run: r, sets, exercises }),
    sets,
    exercises,
    today: day(today),
  });
const close = [set(1, 34), set(3, 34), set(5, 34)];

describe('journeyChallenges', () => {
  it('has none in the water', () => {
    const swimming = { ...stretch, steps: [step('swim')] };
    expect(of([], 9, run({ knownStepIds: ['swim'] }), swimming)).toEqual({ done: [] });
  });

  it('stays away until the skill is mastered and three other days came close', () => {
    expect(of([], 5)).toEqual({ done: [] });
    expect(of(close.slice(0, 2), 9)).toEqual({ done: [] });
    expect(of([...close.slice(0, 2), set(5, 33)], 9)).toEqual({ done: [] });
    expect(of(close, 9, run({ knownStepIds: [] }))).toEqual({ done: [] });
    expect(of(close, 9)).toEqual({ done: [], open: { target: 50, today: 0 } });
    // Today's sets do not make the person ready today.
    expect(of(close, 5)).toEqual({ done: [] });
  });

  it('adds up the day with easier variants, and is done once it is reached', () => {
    expect(of([...close, set(9, 20), set(9, 10, 'easy')], 9).open).toEqual({ target: 50, today: 30 });
    const sets = [...close, set(9, 20), set(9, 30, 'easy')];
    expect(of(sets, 9)).toEqual({ done: [{ target: 50, on: day(9) }] });
    // The next one is not there at once: it needs new days that come close.
    expect(of(sets, 10)).toEqual({ done: [{ target: 50, on: day(9) }] });
    expect(of([...sets, set(11, 50), set(13, 50), set(15, 50)], 17).open).toEqual({ target: 75, today: 0 });
  });

  it('gives nothing for a huge day nobody was ready for', () => {
    expect(of([set(2, 400)], 9)).toEqual({ done: [] });
    expect(of([set(2, 400), set(3, 400)], 9)).toEqual({ done: [] });
  });

  it('never counts on a planned rest day', () => {
    const sets = [...close, set(9, 60)];
    const progress = journeyProgress({ journey, run: run(), sets, exercises });
    const input = { journey, run: run(), progress, sets, exercises, today: day(9) };
    expect(journeyChallenges({ ...input, restDays: [day(9)] }).done).toEqual([]);
    expect(journeyChallenges(input).done).toHaveLength(1);
  });

  it('ends after the last one', () => {
    const sets = [50, 75, 100, 150].flatMap((n, k) => [1, 2, 3, 4].map((i) => set(k * 4 + i, n)));
    expect(of(sets, 60)).toEqual({ done: [50, 75, 100, 150].map((target, k) => ({ target, on: day(k * 4 + 4) })) });
  });

  it('on a stretching journey asks for every step on one day', () => {
    expect(of([], 0, run(), stretch)).toEqual({ done: [] });
    expect(of([set(3, undefined, 'a')], 3, run(), stretch).open).toEqual({ target: 2, today: 1 });
    const both = [set(3, undefined, 'a'), set(3, undefined, 'b')];
    expect(of(both, 3, run(), stretch)).toEqual({ done: [{ target: 2, on: day(3) }] });
    expect(of(both, 9, run(), stretch)).not.toHaveProperty('open');
  });
});

describe('a challenge on a journey with directions', () => {
  const branch = (id: string) => ({ id, name: text, summary: text, steps: [step(id)] });
  const forked: Journey = {
    ...stretch,
    steps: [step('a')],
    fork: { rhythm: { pathId: 'x', stepId: 'y' }, branches: [branch('b'), branch('c')] },
  };
  const both = [set(3, undefined, 'a'), set(3, undefined, 'b')];
  const badges = (branchId?: string, sets = both) =>
    challengeBadges({
      journeys: [forked],
      runs: [run({ knownStepIds: ['a', 'b', 'c'], journeyId: 's', ...(branchId ? { branchId } : {}) })],
      sets,
      blocks: [],
      exercises,
      today: day(9),
    }).map((b) => b.key);

  it('stays when the direction is changed, once per direction', () => {
    expect(badges('b')).toEqual(['challenge:s:2:b']);
    expect(badges('c')).toEqual(['challenge:s:2:b']);
    expect(badges('c', [...both, set(4, undefined, 'a'), set(4, undefined, 'c')])).toEqual([
      'challenge:s:2:b',
      'challenge:s:2:c',
    ]);
  });

  it('offers only the one of the current direction', () => {
    const r = run({ knownStepIds: ['a', 'b', 'c'], branchId: 'c' });
    expect(of(both, 9, r, forked)).toEqual({
      done: [{ target: 2, on: day(3), branchId: 'b' }],
      open: { target: 2, today: 0 },
    });
  });
});

describe('challengeBadges', () => {
  it('gives one per challenge done', () => {
    const sets = [...close, set(9, 50)];
    const runs = [run(), run({ journeyId: 'gone' })];
    expect(challengeBadges({ journeys: [journey], runs, sets, blocks: [], exercises, today: day(20) })).toEqual([
      { id: 'p:challenge:j:50', profileId: 'p', key: 'challenge:j:50', earnedAt: day(9) },
    ]);
  });
});
