import { describe, expect, it } from 'vitest';
import type { Exercise, Journey, JourneyRun, PracticeBlock, PracticeSet } from '../model/types.ts';
import { journeyProgress } from './journeys.ts';
import { journeyMix, journeySong } from './song.ts';

const text = { de: 'x', en: 'x' };
const step = (id: string, goal: Journey['steps'][number]['goal']) => ({ id, exerciseId: id, goal, sound: text });
const journey: Journey = {
  id: 'j',
  name: text,
  summary: text,
  area: 'strength',
  instrument: 'melody',
  ruleIds: [],
  finds: { unit: 'reps', exerciseId: 'extra', journeyId: 'k' },
  steps: [
    step('a', { kind: 'practise', days: 3 }),
    step('b', { kind: 'practise', days: 2 }),
    step('c', { kind: 'beat' }),
  ],
};
const exercises = ['a', 'b', 'c'].map((id) => ({ id }) as Exercise);
const run: JourneyRun = { id: 'r', profileId: 'p', journeyId: 'j', startedOn: '2026-11-02' };
let n = 0;
const set = (day: string, exerciseId: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `s${n++}`,
  profileId: 'p',
  exerciseId,
  at: `${day}T10:00`,
  source: 'tap',
  ...over,
});
const song = (
  sets: PracticeSet[],
  over: { run?: Partial<JourneyRun>; blocks?: PracticeBlock[]; pauses?: { from: string; to: string }[] } = {},
) => {
  const r = { ...run, ...over.run };
  const { blocks, pauses } = over;
  const progress = journeyProgress({ journey, run: r, sets, exercises });
  return journeySong({ journey, run: r, progress, sets, ...(blocks ? { blocks } : {}), ...(pauses ? { pauses } : {}) });
};
const three = ['2026-11-02', '2026-11-04', '2026-11-06'].map((d) => set(d, 'a'));

describe('journeySong', () => {
  it("starts with silence and the journey's own instrument first, the solo last", () => {
    const s = song([]);
    expect(s).toMatchObject({ unlocked: 0, parts: [], bars: [] });
    expect(s.layers).toEqual(['melody', 'bass', 'drums', 'synth', 'percussion', 'solo']);
  });

  it('adds two bars per practice day, however many sets, and an instrument when the step is done', () => {
    const growing = song([set('2026-11-02', 'a'), set('2026-11-02', 'a'), set('2026-11-04', 'a')]);
    expect(growing.bars).toHaveLength(4);
    expect(growing.bars.every((b) => b.layers === 0 && !b.fill)).toBe(true);
    const done = song(three);
    expect(done).toMatchObject({ unlocked: 1, parts: [{ days: 3, bars: 6, from: 0, quiet: false }] });
    expect(done.bars.every((b) => b.layers === 1)).toBe(true);
    expect(done.bars.map((b) => !!b.fill)).toEqual([false, false, false, false, false, true]);
  });

  it('goes on in a new part, and later practice of an old step changes nothing', () => {
    const s = song([...three, set('2026-11-07', 'b'), set('2026-11-08', 'a')]);
    expect(s.parts.map((p) => [p.index, p.from, p.bars])).toEqual([
      [0, 0, 6],
      [1, 6, 2],
    ]);
    expect(s.unlocked).toBe(1);
  });

  it('turns a long break into a quiet passage and takes nothing away', () => {
    const s = song([...three, set('2026-11-20', 'b')]);
    expect(s.parts[1]).toMatchObject({ days: 1, bars: 6, quiet: true });
    expect(s.bars.slice(6).map((b) => !!b.quiet)).toEqual([true, true, true, true, false, false]);
    expect(song([...three, set('2026-11-19', 'b')]).parts[1]).toMatchObject({ bars: 2, quiet: false });
  });

  it('gives no bars for days the plan rests', () => {
    const s = song(three, { pauses: [{ from: '2026-11-04', to: '2026-11-04' }] });
    expect(s.parts[0]).toMatchObject({ days: 2, bars: 4 });
  });

  it('keeps a place for steps the person could do already', () => {
    const s = song([], { run: { knownStepIds: ['a'] } });
    expect(s).toMatchObject({ unlocked: 1, parts: [{ days: 0, bars: 2 }] });
  });

  it("counts a practice block's sets and ignores other people", () => {
    const block = { id: 'blk', profileId: 'p', exerciseId: 'a' } as PracticeBlock;
    const inBlock: PracticeSet = { id: 'x', blockId: 'blk', profileId: 'p', at: '2026-11-03T10:00', source: 'tap' };
    expect(song([inBlock], { blocks: [block] }).bars).toHaveLength(2);
    expect(song([set('2026-11-03', 'a', { profileId: 'q' })]).bars).toHaveLength(0);
  });
});

describe('journeyMix', () => {
  const all = { run: { knownStepIds: ['b', 'c'] } };

  it('has a start, a chapter per step and a finale, with time to read each', () => {
    const s = song(three, all);
    const { bars, chapters } = journeyMix(s);
    expect(chapters.map((c) => [c.kind, c.from])).toEqual([
      ['start', 0],
      ['part', 4],
      ['part', 12],
      ['part', 20],
      ['finale', 28],
    ]);
    expect(bars).toHaveLength(38);
    // Every bar knows its chapter, so the story can follow the music.
    for (const [i, c] of chapters.entries()) expect(bars.findIndex((b) => b.part === i)).toBe(c.from);
    expect(chapters[1]!.part).toBe(s.parts[0]);
  });

  it('keeps long parts and quiet passages whole and ends each part with its fill', () => {
    const days = ['02', '04', '20'].map((d) => set(`2026-11-${d}`, 'a'));
    const s = song(days, all);
    const { bars, chapters } = journeyMix(s);
    const first = bars.slice(chapters[1]!.from, chapters[2]!.from);
    expect(first).toHaveLength(10);
    expect(first.filter((b) => b.quiet)).toHaveLength(4);
    expect(first.at(-1)!.fill).toBe(true);
    expect(bars.at(-1)!.quiet).toBe(true);
  });
});
