import { describe, expect, it } from 'vitest';
import { linesOf, type StoryScene } from '../../core/index.ts';
import { STORIES } from './index.ts';

describe.each(STORIES)('story $id', (story) => {
  const scenes = story.episodes.flatMap((e) => e.scenes);
  const choices = scenes.flatMap((s) => s.choices ?? []);

  it('has its own ids and both languages everywhere', () => {
    expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length);
    const texts = [
      story.name,
      story.teaser,
      story.collects,
      ...story.episodes.map((e) => e.title),
      ...scenes.flatMap((s) => [s.title, ...s.lines.map((l) => l.text)]),
      ...choices.flatMap((c) => [c.label, c.find]),
    ];
    for (const { de, en } of texts) {
      expect(de.trim()).not.toBe('');
      expect(en.trim()).not.toBe('');
    }
  });

  it('only looks back at choices already made, and ends without one', () => {
    const made = new Set<string>();
    for (const s of scenes) {
      for (const l of s.lines) if (l.if !== undefined) expect(made).toContain(l.if);
      s.choices?.forEach((c) => made.add(c.id));
    }
    expect(scenes.at(-1)!.choices).toBeUndefined();
  });

  it('tells every scene whichever way it goes', () => {
    const ways = scenes.reduce<string[][]>(
      (all, s: StoryScene) => (s.choices ? all.flatMap((w) => s.choices!.map((c) => [...w, c.id])) : all),
      [[]],
    );
    for (const picks of ways) for (const s of scenes) expect(linesOf(s, picks).length).toBeGreaterThan(0);
  });
});
