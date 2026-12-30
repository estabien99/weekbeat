import { describe, expect, it } from 'vitest';
import type { Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import type { Pad } from './mixer.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import de from './i18n/de.json';
import en from './i18n/en.json';
import {
  MOODS,
  crateOf,
  crateFor,
  goalOffers,
  goesWith,
  matesOf,
  recordText,
  skillAtHand,
  stagePlaces,
  surpriseRecord,
  triedOf,
  type CrateInput,
} from './crate.ts';

const input = (
  over: Partial<Profile> = {},
  rest: Partial<Omit<CrateInput, 'world'>> & Partial<CrateInput['world']> = {},
) => {
  const { enrollments = [], blocks = [], coop = false, logs = [], planned = [], ...more } = rest;
  const p = profile(over);
  return {
    profile: p,
    today: '2026-11-18',
    runs: [],
    world: { logs, planned, blocks, enrollments, profiles: [p], coop },
    ...more,
  };
};
const crate = (...args: Parameters<typeof input>) => crateOf(input(...args));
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

  it('offers what rests again, first of all for its place', () => {
    const runs = [
      { journeyId: 'push-up', resting: true },
      { journeyId: 'out-of-the-saddle', resting: true },
      { journeyId: 'evening' },
    ];
    const offers = ids(crateFor('percussion', input({}, { runs })));
    expect([...offers].slice(0, 2).sort()).toEqual(['journey:out-of-the-saddle', 'journey:push-up']);
    expect(offers).not.toContain('journey:evening');
    expect(ids(crate({}, { runs }).short)).toContain('journey:push-up');
    expect(ids(crate({}, { runs }).short)).not.toContain('journey:evening');
  });

  it('knows where a record plays: a skill brings the routine of its kind along while there is none', () => {
    const find = (id: string) => crate().short.find((r) => r.id === id)!;
    expect(stagePlaces(find('journey:push-up'), input())).toEqual(['percussion', 'drums']);
    const e = { id: 'e', profileId: 'p-a', pathId: 'stay-flexible', startedOn: '2026-11-02' };
    const walking = input({}, { enrollments: [e] });
    expect(stagePlaces(find('journey:push-up'), walking)).toEqual(['percussion']);
    expect(stagePlaces({ id: 'big', href: '', kind: 'big' }, input())).toEqual([]);
    // Routines first; without a routine to bring along, only they make the place play.
    expect(ids(crateFor('drums', input()))[0]).toBe('routine:strength-basics');
    expect(crateFor('drums', walking).some((r) => r.kind === 'journey')).toBe(false);
    expect(ids(crateFor('bass', input()))).toContain('routine:active-150');
    expect(ids(crateFor('synth', input()))).toContain('journey:swimming');
  });

  it('surprises with a skill or a routine for at home, never twice the same', () => {
    const all = MOODS.filter((m) => m !== 'sport').flatMap((m) => crate()[m]);
    const picks = Array.from({ length: 200 }, (_, i) => surpriseRecord(all, 'journey:push-up', () => i / 200)!);
    expect(new Set(picks.map((r) => r.kind))).toEqual(new Set(['journey', 'routine']));
    expect(ids(picks)).not.toContain('journey:push-up');
    expect(ids(picks)).not.toContain('journey:swimming');
    expect(surpriseRecord([])).toBeUndefined();
  });

  it('has every sport the person has not picked: what rests first, then kinds they do not know yet', () => {
    const { sport } = crate({
      hobbies: ['mtb', 'yoga'],
      activityMix: [{ activityTypeId: 'yoga', amount: 'off' }],
    });
    expect(sport).toHaveLength(activityCatalogue.length - 1);
    expect(ids(sport)[0]).toBe('record:yoga');
    expect(ids(sport)).not.toContain('record:mtb');
    const first = sport.slice(1, 9).map((r) => (r.kind === 'sport' ? r.activity.category : ''));
    expect(new Set(first).size).toBe(8);
    expect(first).not.toContain('cycling');
    // Whoever does a wheelchair sport finds those first.
    expect(ids(crate({ hobbies: ['handbike'] }).sport.slice(0, 6)).every((id) => id.includes('wheel'))).toBe(true);
  });

  it('offers the sports that play at a place, after everything else', () => {
    const offers = crateFor('bass', input());
    expect(ids(offers)).toContain('record:jogging');
    expect(offers.findIndex((r) => r.kind === 'sport')).toBeGreaterThan(0);
    expect(crateFor('percussion', input()).some((r) => r.kind === 'sport')).toBe(false);
    const never = crate().sport.filter((r) => r.kind === 'sport' && r.activity.suggest === 'never');
    expect(surpriseRecord(never)).toBeUndefined();
  });

  it('knows what goes with a sport or a skill, until the two are there', () => {
    const sport = (id: string): Pad => ({
      id: `sport:${id}`,
      row: 'does',
      kind: 'sport',
      done: 0,
      planned: 0,
      activityIds: [id],
    });
    const skill = { id: 'skill', row: 'grows', kind: 'skill', name: { de: '', en: '' }, of: 1 } as Pad;
    const [ride, yoga] = [sport('mtb'), sport('yoga')];
    const likes = input({ hobbies: ['mtb'] });
    const mates = matesOf(ride, [ride], likes);
    expect(mates).toHaveLength(2);
    for (const r of mates) expect(['journey:trunk', 'journey:plank', 'journey:out-of-the-saddle']).toContain(r.id);
    expect(matesOf(ride, [ride, skill], likes, { id: 'plank' })).toEqual([]);
    // The skill has its ride, or asks for something calm.
    expect(matesOf(skill, [ride, skill], likes, { id: 'plank' })).toEqual([]);
    const calm = matesOf(skill, [ride, skill], likes, { id: 'push-up' });
    expect(calm.map((r) => r.kind === 'sport' && r.activity.category)).toEqual(['mobility', 'mobility']);
    expect(matesOf(skill, [ride, yoga, skill], likes, { id: 'push-up' })).toEqual([]);
    expect(matesOf(ride, [ride], input({ hobbies: ['mtb'], game: { enabled: false } }))).toEqual([]);
  });

  it('names an activity of the person that goes with a skill, never in the plain mode', () => {
    const trunk = crate().short.find((r) => r.id === 'journey:trunk')!;
    expect(goesWith(trunk, profile({ hobbies: ['mtb'] }))?.id).toBe('mtb');
    expect(goesWith(trunk, profile({ hobbies: ['jogging'] }))).toBeUndefined();
    expect(goesWith(trunk, profile({ hobbies: ['mtb'], game: { enabled: false } }))).toBeUndefined();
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

  it('has nothing made for a bike for people without one', () => {
    const every = (...args: Parameters<typeof input>) => {
      const all = crate(...args);
      return MOODS.flatMap((m) => ids(all[m]));
    };
    const walker = { hobbies: ['brisk-walking'] };
    for (const id of ['journey:out-of-the-saddle', 'routine:mtb-balance']) {
      expect(every(walker)).not.toContain(id);
      expect(every({ hobbies: ['mtb'] })).toContain(id);
      const ride = { id: 'l', profileId: 'p-a', activityTypeId: 'cycling-easy', start: '2026-11-10T08:00' };
      expect(every(walker, { logs: [{ ...ride, durationMin: 30, source: 'manual' }] })).toContain(id);
    }
  });

  it('asks along to the next session that is still to come', () => {
    const s = (id: string, start: string, over: object = {}) => ({
      ...{ id, profileId: 'p-a', activityTypeId: 'jogging', start, durationMin: 30 },
      ...{ source: 'planner' as const, status: 'accepted' as const, why: { de: '', en: '' } },
      ...over,
    });
    const meet = (planned: ReturnType<typeof s>[], now = '2026-11-18T12:00') =>
      crate({}, { planned, now }).together.find((r) => r.kind === 'meet')!;
    expect(meet([]).href).toBe('#/woche');
    const early = s('early', '2026-11-18T07:00');
    const tonight = s('tonight', '2026-11-18T18:00');
    const friday = s('friday', '2026-11-20T18:00');
    expect(meet([early])).not.toHaveProperty('session');
    expect(meet([early, tonight])).toHaveProperty('session', tonight);
    expect(meet([friday, tonight]).href).toBe('#/woche/fragen/2026-11-20/friday');
    expect(meet([s('x', '2026-11-19T18:00', { profileId: 'p-b' }), friday])).toHaveProperty('session', friday);
    expect(meet([s('x', '2026-11-19T18:00', { meet: { asked: true } }), friday])).toHaveProperty('session', friday);
  });

  it('keeps a skill in sight whose equipment is missing, the ones for the own sports in front', () => {
    const { short, you } = crate({ hobbies: ['bouldering'] });
    expect(short[0]).toMatchObject({ id: 'journey:climbing-grip' });
    expect(short[0]).toHaveProperty('missing');
    expect(you[0]!.id).toBe('journey:climbing-grip');
    expect(skillAtHand(crate({ hobbies: ['bouldering', 'jogging'] }))?.id).toBe('journey:sure-footed');
    const kettlebell = short.findIndex((r) => r.id === 'journey:kettlebell');
    expect(kettlebell).toBeGreaterThan(short.findIndex((r) => r.id === 'journey:push-up'));
    expect(crate({}, { gear: ['kettlebell'] }).short.find((r) => r.id === 'journey:kettlebell')).not.toHaveProperty(
      'missing',
    );
    for (let i = 0; i < 100; i++) expect(surpriseRecord(short, undefined, () => i / 100)).not.toHaveProperty('missing');
  });

  it('has every skill, and routines to walk together in a cooperative household', () => {
    const { short, together } = crate();
    expect(short.length).toBeGreaterThan(journeys.length / 2);
    // Learned at the pool, and best with someone.
    expect(ids(short)).not.toContain('journey:swimming');
    expect(ids(together)).toContain('journey:swimming');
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

it('keeps what the person tried, once each, newest first', () => {
  const log = (start: string, activityTypeId: string, over = {}) => ({
    id: start,
    profileId: 'p-a',
    activityTypeId,
    start,
    durationMin: 30,
    source: 'manual',
    ...over,
  });
  const { profile, world } = input(
    {},
    {
      logs: [
        log('2026-11-01T10:00', 'yoga'),
        log('2026-11-05T10:00', 'mtb'),
        log('2026-11-09T10:00', 'yoga'),
        log('2026-11-10T10:00', 'jogging', { micro: true }),
        log('2026-11-10T10:00', 'jogging', { profileId: 'p-b' }),
      ],
    },
  );
  const runs = [{ journeyId: 'push-up', startedOn: '2026-11-03' }];
  expect(ids(triedOf({ profile, world, runs }))).toEqual(['record:mtb', 'journey:push-up', 'record:yoga']);
});
