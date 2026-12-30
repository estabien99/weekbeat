import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PathEnrollment, PlannedSession, Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { cablesOf, mixerOf, type MixerInput } from './mixer.ts';

const TODAY = '2026-11-18'; // a Wednesday
const log = (activityTypeId: string, day: string): LoggedActivity => ({
  id: `${activityTypeId}${day}`,
  profileId: 'p-a',
  activityTypeId,
  start: `2026-11-${day}T18:00`,
  durationMin: 60,
  source: 'manual',
});
const enrolled = (pathId: string): PathEnrollment => ({
  id: pathId,
  profileId: 'p-a',
  pathId,
  startedOn: '2026-11-02',
});
const mixer = (
  over: Partial<Profile> = {},
  rest: Partial<Omit<MixerInput, 'world'>> & Partial<MixerInput['world']> = {},
) => {
  const { logs = [], planned = [], blocks = [], enrollments = [], ...more } = rest;
  const p = profile(over);
  return mixerOf({
    profile: p,
    today: TODAY,
    runs: [],
    sets: [],
    world: { logs, planned, blocks, enrollments, profiles: [p], coop: false },
    ...more,
  });
};
const run = (journeyId: string, knownStepIds: string[] = []) => ({
  id: 'r',
  profileId: 'p-a',
  journeyId,
  startedOn: '2026-11-02',
  knownStepIds,
});
const ids = (m: ReturnType<typeof mixer>) => m.pads.map((p) => p.id);
const wires = (m: ReturnType<typeof mixer>) => m.wires.map((w) => w.join(' > '));

describe('the mixer on "Entdecken"', () => {
  it('has empty places for something to learn and a big goal', () => {
    const m = mixer();
    expect(ids(m)).toEqual(['sport:mtb', 'mini', 'learn', 'goal:0', 'aim']);
    expect(wires(m)).toEqual(['sport:mtb > goal:0']);
  });

  it('works for someone who named no activity', () => {
    expect(wires(mixer({ hobbies: [] }))).toEqual(['sport:any > goal:0']);
  });

  it('joins an activity only with the goals it counts for', () => {
    const m = mixer({
      style: 'personal',
      hobbies: ['yoga', 'mtb', 'bodyweight-circuit'],
      goals: [
        { kind: 'sessions', target: 2, activityTypeIds: ['mtb'] },
        { kind: 'sessions', target: 1, categories: ['strength'] },
      ],
    });
    expect(wires(m).sort()).toEqual(['sport:mtb > goal:0', 'sport:strength > goal:1']);
    expect(ids(m)).toContain('sport:yoga');
  });

  it('shows what the person did most lately first, each at its place on the stage', () => {
    const m = mixer(
      { hobbies: ['mtb', 'yoga', 'jogging'] },
      { logs: [log('jogging', '10'), log('jogging', '17'), log('yoga', '12')] },
    );
    expect(m.pads.slice(0, 3).map((p) => [p.id, p.place])).toEqual([
      ['sport:jogging', 'bass'],
      ['sport:yoga', 'melody'],
      ['sport:mtb', 'bass'],
    ]);
    expect(m.pads[0]).toMatchObject({ done: 1, planned: 0 });
  });

  it('leaves out what the person switched off, and counts what is still to come', () => {
    const planned = [
      { id: 's', profileId: 'p-a', activityTypeId: 'mtb', start: '2026-11-20T18:00', status: 'accepted' },
      { id: 'gone', profileId: 'p-a', activityTypeId: 'mtb', start: '2026-11-19T18:00', status: 'skipped' },
      { id: 'next', profileId: 'p-a', activityTypeId: 'mtb', start: '2026-11-24T18:00', status: 'accepted' },
    ].map((s): PlannedSession => ({ durationMin: 60, why: { de: '', en: '' }, ...s }) as PlannedSession);
    const m = mixer(
      { hobbies: ['mtb', 'yoga'], activityMix: [{ activityTypeId: 'yoga', amount: 'off' }] },
      { planned },
    );
    expect(ids(m)).not.toContain('sport:yoga');
    expect(m.pads[0]).toMatchObject({ planned: 1 });
    // Done all the same this week: then it is there.
    const off = { hobbies: ['mtb'], activityMix: [{ activityTypeId: 'yoga', amount: 'off' as const }] };
    expect(ids(mixer(off, { logs: [log('yoga', '16')] }))).toContain('sport:yoga');
    expect(ids(mixer(off, { logs: [log('yoga', '12')] }))).not.toContain('sport:yoga');
  });

  it('leads from the rides over the long one to the big goal, until its day is over', () => {
    const bigGoal = {
      activityTypeId: 'mtb',
      distanceKm: 60,
      date: '2027-02-20',
      from: { distanceKm: 25, durationMin: 100 },
      since: '2026-11-02',
    };
    const m = mixer({ bigGoal, hobbies: ['mtb', 'yoga'] });
    expect(wires(m)).toEqual(expect.arrayContaining(['sport:mtb > long', 'long > big']));
    expect(wires(m)).not.toContain('sport:yoga > long');
    expect(ids(mixer({ bigGoal: { ...bigGoal, date: '2026-11-01' } }))).not.toContain('big');
  });

  it('joins a goal for the year with the activities that add to it, once its year is here', () => {
    const goal = { id: 'y', kind: 'year' as const, year: 2026, unit: 'km' as const, target: 1500 };
    const p = { hobbies: ['yoga', 'jogging', 'mtb'], collectGoals: [{ ...goal, activityTypeIds: ['mtb'] }] };
    expect(wires(mixer(p)).filter((w) => w.endsWith('collect:y'))).toEqual(['sport:mtb > collect:y']);
    const all = { ...goal, unit: 'days' as const };
    expect(wires(mixer({ hobbies: ['mtb', 'yoga'], collectGoals: [all] }))).toEqual(
      expect.arrayContaining(['sport:mtb > collect:y', 'sport:yoga > collect:y']),
    );
    const next = mixer({ collectGoals: [{ ...all, year: 2027 }] });
    expect(ids(next)).toContain('collect:y');
    expect(wires(next).join()).not.toContain('collect:y');
    expect(ids(mixer({ collectGoals: [{ ...all, year: 2025 }] }))).not.toContain('collect:y');
  });

  it('feeds a number from short exercises and a block of that exercise, not from workouts', () => {
    const collectGoals = [
      { id: 'n', kind: 'number' as const, exerciseId: 'push-up', target: 1000, since: '2026-11-02' },
    ];
    const block = {
      id: 'b',
      profileId: 'p-a',
      exerciseId: 'knee-push-up',
      startOn: '2026-11-09',
      weeks: 2,
      weekdays: [1 as const],
      setsPerDay: 2,
      test: { on: '2026-11-09', reps: 12 },
    };
    const p = { hobbies: ['bodyweight-circuit'], collectGoals };
    const feeds = (m: ReturnType<typeof mixer>) => wires(m).filter((w) => w.endsWith('collect:n'));
    expect(feeds(mixer(p))).toEqual(['mini > collect:n']);
    expect(feeds(mixer(p, { blocks: [block] }))).toEqual(['mini > collect:n', 'block > collect:n']);
    expect(feeds(mixer(p, { blocks: [{ ...block, exerciseId: 'bridge' }] }))).toEqual(['mini > collect:n']);
  });

  it('has a socket for goals as long as there is room for one', () => {
    const bigGoal = {
      activityTypeId: 'mtb',
      distanceKm: 60,
      date: '2027-02-20',
      from: { distanceKm: 25, durationMin: 100 },
      since: '2026-11-02',
    };
    const year = { id: 'y', kind: 'year' as const, year: 2026, unit: 'days' as const, target: 100 };
    const number = { id: 'n', kind: 'number' as const, exerciseId: 'push-up', target: 1000, since: '2026-11-02' };
    expect(ids(mixer({ bigGoal }))).toContain('aim');
    expect(ids(mixer({ bigGoal, collectGoals: [year, number] }))).not.toContain('aim');
  });

  it('feeds a skill from short exercises, and from workouts only where they start with it', () => {
    const strong = { hobbies: ['bodyweight-circuit'] };
    const push = mixer(strong, { runs: [run('push-up', ['incline-push-up'])] });
    expect(wires(push)).toEqual(expect.arrayContaining(['mini > skill', 'sport:strength > skill', 'skill > step']));
    const evening = mixer(strong, { runs: [run('evening')] });
    expect(wires(evening)).toContain('mini > skill');
    expect(wires(evening)).not.toContain('sport:strength > skill');
  });

  it('feeds learning to swim from days in the water, not from sets at home', () => {
    const m = mixer({ hobbies: ['swimming-laps', 'mtb'] }, { runs: [run('swimming')] });
    expect(wires(m).filter((w) => w.endsWith('> skill'))).toEqual(['sport:swimming-laps > skill']);
  });

  it('opens a new direction with a skill and its routine together', () => {
    const known = ['incline-push-up', 'knee-push-up'];
    const alone = mixer({}, { runs: [run('push-up', known)] });
    expect(wires(alone).filter((w) => w.endsWith('> fork'))).toEqual(['skill > fork']);
    const both = mixer({}, { runs: [run('push-up', known)], enrollments: [enrolled('strength-basics')] });
    expect(wires(both).filter((w) => w.endsWith('> fork'))).toEqual(['skill > fork', 'rhythm > fork']);
    // Another routine has no part in it.
    const other = mixer({}, { runs: [run('push-up', known)], enrollments: [enrolled('active-150')] });
    expect(wires(other).filter((w) => w.endsWith('> fork'))).toEqual(['skill > fork']);
  });

  it('feeds a routine from what counts for its step', () => {
    const m = mixer(
      { hobbies: ['mtb', 'bodyweight-circuit'] },
      { enrollments: [enrolled('strength-basics'), enrolled('active-breaks')] },
    );
    expect(wires(m)).toEqual(expect.arrayContaining(['sport:strength > rhythm', 'mini > breaks']));
    expect(wires(m)).not.toContain('sport:mtb > rhythm');
  });

  it('tells the story on with every activity, and has neither story nor hidden things in the plain mode', () => {
    const adventures = [{ storyId: 'bandtour', startedAt: '2026-11-16T08:00', at: 0, picks: [] }];
    const facts = { runs: [run('push-up')] };
    const m = mixer({ hobbies: ['mtb', 'yoga'], adventures }, facts);
    expect(wires(m)).toEqual(expect.arrayContaining(['sport:mtb > story', 'sport:yoga > story', 'mini > find']));
    const plain = mixer({ adventures, game: { enabled: false } }, facts);
    expect(ids(plain)).not.toContain('story');
    expect(ids(plain)).not.toContain('find');
    expect(ids(plain).filter((id) => id.startsWith('pair'))).toEqual([]);
    expect(ids(plain)).toContain('step');
  });

  it('names what the short exercise opens next', () => {
    const sets = ['03', '04'].map((d) => ({
      id: d,
      profileId: 'p-a',
      exerciseId: 'push-up',
      at: `2026-11-${d}T08:00`,
      reps: 60,
      source: 'tap' as const,
    }));
    const find = (n: number) =>
      mixer({}, { runs: [run('push-up')], sets: sets.slice(0, n) }).pads.find((p) => p.id === 'find');
    expect(find(1)).toMatchObject({ find: 'sound', done: 60, target: 100 });
    const lit = (journeyId: string) => {
      const m = mixer({ hobbies: ['bodyweight-circuit'] }, { runs: [run(journeyId)] });
      return [...cablesOf(m.wires, 'find').on].sort();
    };
    // Workouts add no repetitions, but they are days of practice.
    expect(lit('push-up')).toEqual(['find', 'mini']);
    expect(lit('deep-squat')).toContain('skill');
    expect(find(2)).toMatchObject({ find: 'exercise', name: { de: expect.any(String) }, done: 120, target: 500 });
  });

  it('joins a skill and an activity that open something together, one for those who like it simple', () => {
    const facts = { runs: [run('trunk', ['reverse-crunch'])] };
    const hobbies = ['mtb', 'yoga'];
    const all = mixer({ style: 'personal', hobbies }, facts);
    expect(
      wires(all)
        .filter((w) => w.includes('> pair:'))
        .sort(),
    ).toEqual([
      'skill > pair:strong-calm',
      'skill > pair:trunk-wheels',
      'sport:mtb > pair:trunk-wheels',
      'sport:yoga > pair:strong-calm',
    ]);
    // The nearer one: rides are already logged.
    const simple = mixer({ style: 'simple', hobbies }, { ...facts, logs: [log('mtb', '10')] });
    expect(ids(simple).filter((id) => id.startsWith('pair'))).toEqual(['pair:trunk-wheels']);
    expect(ids(mixer({ hobbies: ['jogging'] }, facts)).filter((id) => id.startsWith('pair'))).toEqual([]);
  });

  it('keeps a pair that has opened: the two still go together', () => {
    const logs = ['2026-10-20', '2026-10-27', '2026-11-03'].map((d) => ({
      ...log('mtb', '01'),
      id: d,
      start: `${d}T18:00`,
    }));
    for (const last of ['17', '10']) {
      const facts = { runs: [run('trunk', ['reverse-crunch', 'superman'])], logs: [...logs, log('mtb', last)] };
      const pair = mixer({}, facts).pads.find((p) => p.id === 'pair:trunk-wheels');
      expect(pair).toMatchObject({ state: { openedOn: `2026-11-${last}` } });
    }
  });

  it('joins only pads that are there', () => {
    const m = mixer(
      { style: 'personal', hobbies: ['mtb', 'yoga', 'bodyweight-circuit'] },
      { runs: [run('squat')], enrollments: [enrolled('mtb-balance'), enrolled('stair-snacks')] },
    );
    for (const w of m.wires) for (const id of w) expect(ids(m)).toContain(id);
    expect(new Set(ids(m)).size).toBe(m.pads.length);
  });
});

describe('cables', () => {
  const all = [
    ['a', 'b'],
    ['b', 'c'],
    ['x', 'c'],
    ['a', 'y'],
  ] as const;

  it('light up all the way there and back, not sideways', () => {
    const { on, lit } = cablesOf(all, 'b');
    expect([...on].sort()).toEqual(['a', 'b', 'c']);
    expect(all.filter(lit)).toEqual([
      ['a', 'b'],
      ['b', 'c'],
    ]);
    expect([...cablesOf(all, 'c').on].sort()).toEqual(['a', 'b', 'c', 'x']);
  });
});
