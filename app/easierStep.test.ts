import { describe, expect, it } from 'vitest';
import { journeyProgress, type Id, type PracticeSet } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { easierStep } from './easierStep.ts';

const at = (steps: number, journeyId: Id, ...done: [Id, number, number?][]) => {
  const journey = journeys.find((j) => j.id === journeyId)!;
  const sets = done.map(([exerciseId, day, reps]): PracticeSet => ({
    id: `${day}`,
    profileId: 'p',
    exerciseId,
    at: `2026-11-0${day}T08:00`,
    ...(reps ? { reps } : {}),
    source: 'tap',
  }));
  const knownStepIds = journey.steps.slice(0, steps).map((s) => s.id);
  const run = { id: 'r', profileId: 'p', journeyId, startedOn: '2026-11-01', knownStepIds };
  return easierStep(journeyProgress({ journey, run, sets, exercises: exerciseLibrary }), sets);
};
const ones = (id: Id, days: number) => Array.from({ length: days }, (_, i): [Id, number, number] => [id, i + 1, 1]);

describe('something easier for a step that does not work yet (#372)', () => {
  it('waits for three days without more once there is a number', () => {
    expect(at(4, 'pull-up', ...ones('pull-up', 3))).toBeUndefined();
    const stuck = at(4, 'pull-up', ...ones('pull-up', 4));
    expect(stuck).toMatchObject({ kind: 'before', why: 'stuck', exercise: { id: 'negative-pull-up' }, leads: false });
  });

  it('is there at once while the step has no number, and leads from the first time it was taken', () => {
    expect(at(4, 'pull-up')).toMatchObject({ why: 'untried', leads: false });
    expect(at(4, 'pull-up', ['negative-pull-up', 3, 2])).toMatchObject({ why: 'untried', leads: true });
    expect(at(4, 'pull-up', ['negative-pull-up', 3, 2], ['pull-up', 5, 1])).toBeUndefined();
    // The set that opened the step is no sign that the next one is too hard.
    const opening: [Id, number, number][] = [
      ['negative-pull-up', 2, 2],
      ['negative-pull-up', 3, 4],
    ];
    expect(at(3, 'pull-up', ...opening)).toMatchObject({ why: 'untried', leads: false });
    expect(at(3, 'pull-up', ...opening, ['negative-pull-up', 5, 4])).toMatchObject({ leads: true });
  });

  it('comes back to the step itself every few days', () => {
    const after = (days: number) => at(4, 'pull-up', ...ones('negative-pull-up', days))?.leads;
    expect([0, 1, 2, 3, 4, 5, 6].map(after)).toEqual([false, true, true, false, true, true, false]);
  });

  it('takes the easier form where the library has one, and nothing at the start or for days of practice', () => {
    const easier = at(2, 'push-up', ...ones('push-up', 4));
    expect(easier).toMatchObject({ kind: 'easier', exercise: { id: 'knee-push-up' } });
    expect(at(0, 'pull-up', ...ones('scapula-pull', 4))).toBeUndefined();
    expect(at(1, 'front-split')).toBeUndefined();
  });
});
