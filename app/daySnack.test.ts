import { describe, expect, it } from 'vitest';
import type { PracticeSet } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { snackDone, snackIdeas } from './daySnack.ts';

const anyone = { hobbies: ['running'] };
const plank = exerciseLibrary.find((e) => e.id === 'plank')!;
const ids = (list: ReturnType<typeof snackIdeas>) => list.map((i) => i.exercise.id);
const set = (more: Partial<PracticeSet>): PracticeSet => ({
  id: 's',
  profileId: 'p',
  exerciseId: 'glute-bridge',
  at: '2026-12-30T08:00',
  source: 'tap',
  ...more,
});

describe('the snack of the day', () => {
  it('has six ideas from the library that need nothing, some of them for sitting', () => {
    const ideas = snackIdeas(anyone, '2026-12-30');
    expect(new Set(ids(ideas)).size).toBe(6);
    expect(ideas.every((i) => i.exercise.equipment.every((q) => q === 'none'))).toBe(true);
    expect(ideas.filter((i) => i.place === 'sitting')).toHaveLength(2);
  });

  it('starts with another idea on the next day and stays the same all day', () => {
    const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
    expect(new Set(days.map((d) => ids(snackIdeas(anyone, d))[0])).size).toBe(6);
    expect(ids(snackIdeas(anyone, days[0]!))).toEqual(ids(snackIdeas(anyone, days[0]!)));
  });

  it('puts the open step of the own skill first, and never twice', () => {
    expect(ids(snackIdeas(anyone, '2026-12-30', plank))[0]).toBe('plank');
    const bridge = exerciseLibrary.find((e) => e.id === 'glute-bridge')!;
    const list = ids(snackIdeas(anyone, '2026-12-30', bridge));
    expect(list.filter((id) => id === 'glute-bridge')).toHaveLength(1);
    expect(list[0]).toBe('glute-bridge');
  });

  it('offers only ideas for sitting to people with a wheelchair sport', () => {
    for (const hobby of ['wheeling', 'wheelchair-basketball']) {
      const ideas = snackIdeas({ hobbies: ['running', hobby] }, '2026-12-30');
      expect(ideas).toHaveLength(2);
      expect(ideas.every((i) => i.place === 'sitting')).toBe(true);
    }
  });

  it('is done with the last set of today, but not with a test, a block or another day', () => {
    const ideas = snackIdeas(anyone, '2026-12-30');
    const done = (...sets: PracticeSet[]) => snackDone(ideas, sets, '2026-12-30')?.set.id;
    expect(done()).toBeUndefined();
    expect(done(set({ at: '2026-12-29T08:00' }))).toBeUndefined();
    expect(done(set({ test: true, reps: 5 }))).toBeUndefined();
    expect(done(set({ blockId: 'b' }))).toBeUndefined();
    expect(done(set({ exerciseId: 'plank' }))).toBeUndefined();
    expect(done(set({ id: 'late', at: '2026-12-30T18:00' }), set({ id: 'early' }))).toBe('late');
  });
});
