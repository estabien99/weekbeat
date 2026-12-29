import { describe, expect, it } from 'vitest';
import type { Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { journeys } from '../exercises/journeys/index.ts';
import de from './i18n/de.json';
import en from './i18n/en.json';
import { MOODS, crateOf, goalOffers, recordText, skillOffers, type CrateInput } from './crate.ts';

const crate = (
  over: Partial<Profile> = {},
  rest: Partial<Omit<CrateInput, 'world'>> & Partial<CrateInput['world']> = {},
) => {
  const { enrollments = [], blocks = [], coop = false, ...more } = rest;
  const p = profile(over);
  return crateOf({
    profile: p,
    today: '2026-11-18',
    runs: [],
    world: { logs: [], planned: [], blocks, enrollments, profiles: [p], coop },
    ...more,
  });
};
const ids = (list: { id: string }[]) => list.map((r) => r.id);

describe('the record crate', () => {
  it('offers a goal for the year and one for a number until there is one', () => {
    expect(ids(crate().big)).toEqual(expect.arrayContaining(['year', 'number']));
    const year = { id: 'y', kind: 'year' as const, unit: 'days' as const, target: 100 };
    expect(ids(crate({ collectGoals: [{ ...year, year: 2026 }] }).big)).not.toContain('year');
    expect(ids(crate({ collectGoals: [{ ...year, year: 2025 }] }).big)).toContain('year');
  });

  it('has goals only while there is room for them', () => {
    const kinds = (over: Partial<Profile>) => goalOffers(profile(over), '2026-11-18').map((r) => r.id);
    expect(kinds({})).toEqual(['big', 'year', 'number']);
    const number = (id: string) => ({ id, kind: 'number' as const, exerciseId: id, target: 9, since: '2026-11-02' });
    expect(kinds({ collectGoals: [number('push-up')] })).toEqual(['big', 'year']);
    expect(kinds({ collectGoals: ['a', 'b', 'c', 'd'].map(number) })).toEqual(['big']);
  });

  it('offers what rests again, first of all in the socket', () => {
    const runs = [
      { journeyId: 'push-up', resting: true },
      { journeyId: 'out-of-the-saddle', resting: true },
      { journeyId: 'evening' },
    ];
    const offers = ids(skillOffers({ profile: profile(), runs }));
    expect(offers).toHaveLength(3);
    expect([...offers].slice(0, 2).sort()).toEqual(['journey:out-of-the-saddle', 'journey:push-up']);
    expect(offers).not.toContain('journey:evening');
    expect(ids(crate({}, { runs }).short)).toContain('journey:push-up');
    expect(ids(crate({}, { runs }).short)).not.toContain('journey:evening');
  });

  it('starts with what goes with the sports, and mixes kinds', () => {
    const { you } = crate();
    expect(you[0]!.id).toBe('journey:out-of-the-saddle');
    expect(new Set(you.slice(0, 4).map((r) => r.kind)).size).toBeGreaterThan(2);
    for (const list of Object.values(crate())) expect(new Set(ids(list)).size).toBe(list.length);
  });

  it('leaves out what is already on the mixer', () => {
    const e = { id: 'e', profileId: 'p-a', pathId: 'mtb-balance', startedOn: '2026-11-02' };
    const all = crate(
      {
        bigGoal: {
          activityTypeId: 'mtb',
          distanceKm: 60,
          date: '2027-02-20',
          from: { distanceKm: 25, durationMin: 100 },
          since: '2026-11-02',
        },
      },
      { runs: [{ journeyId: 'out-of-the-saddle' }], enrollments: [e] },
    );
    const every = MOODS.flatMap((m) => ids(all[m]));
    for (const id of ['big', 'journey:out-of-the-saddle', 'routine:mtb-balance']) expect(every).not.toContain(id);
  });

  it('offers a story first to those who came for one, and none in the plain mode', () => {
    expect(crate({ style: 'adventure' }).you[1]!.kind).toBe('story');
    const plain = crate({ game: { enabled: false } });
    expect(plain.music).toEqual([]);
    expect(MOODS.flatMap((m) => plain[m]).some((r) => r.kind === 'story')).toBe(false);
  });

  it('has every skill the equipment at home allows, and routines to walk together in a cooperative household', () => {
    const { short, together } = crate();
    expect(short.length).toBeGreaterThan(journeys.length / 2);
    expect(ids(short)).not.toContain('journey:kettlebell');
    // Learned at the pool, and best with someone.
    expect(ids(short)).not.toContain('journey:swimming');
    expect(ids(together)).toContain('journey:swimming');
    expect(ids(crate({}, { gear: ['kettlebell'] }).short)).toContain('journey:kettlebell');
    expect(together.map((r) => r.kind)).toEqual(['meet', 'journey']);
    expect(crate({}, { coop: true }).together.length).toBeGreaterThan(2);
  });

  it.each([
    ['de', de],
    ['en', en],
  ] as const)('says what every record asks, feeds and opens (%s)', (lang, texts) => {
    const t = ((key: string, o: Record<string, unknown> = {}) => {
      const find = (k: string) =>
        k.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], texts);
      const text = find(key) ?? find(`${key}_other`);
      if (typeof text !== 'string') throw new Error(`No text for ${key}`);
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(o[k]));
    }) as unknown as Parameters<typeof recordText>[1];
    const all = crate();
    for (const m of MOODS)
      for (const r of all[m])
        for (const line of Object.values(recordText(r, t, lang))) expect(line).not.toMatch(/undefined|^$/);
  });
});
