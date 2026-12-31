import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { AimSong, LoggedActivity, Profile } from '../model/types.ts';
import {
  playing,
  renewSongs,
  songGoal,
  songSport,
  songStates,
  suggestSongs,
  type SongBasis,
  type SongInput,
} from './setList.ts';

const log = (activityTypeId: string, on: string, distanceKm?: number, profileId = 'p') =>
  ({
    id: `${activityTypeId}${on}${profileId}`,
    profileId,
    activityTypeId,
    start: `${on}T18:00`,
    durationMin: 45,
    distanceKm,
    source: 'manual',
  }) as LoggedActivity;
const input = (logs: LoggedActivity[], over: Partial<SongInput> = {}): SongInput => ({
  profile: { id: 'p', goals: [{ kind: 'sessions', target: 3 }], hobbies: [] } as unknown as Profile,
  since: '2026-11-02',
  today: '2026-11-25',
  logs,
  sets: [],
  blocks: [],
  exercises: [],
  catalogue: activityCatalogue,
  rules: knowledgeRules,
  ...over,
});
const song = (over: Partial<AimSong>): AimSong => ({ id: 's', kind: 'total', target: 1, ...over });
const state = (s: Partial<AimSong>, i: SongInput) => {
  const { done, finished } = songStates([song(s)], i)[0]!;
  return [done, finished];
};

describe('how far a song is (#347)', () => {
  it('counts the person’s own sessions since the goal began, and nobody else’s', () => {
    const logs = [
      log('jogging', '2026-11-01', 20),
      log('jogging', '2026-11-10', 6),
      log('jogging', '2026-11-12', 7.5),
      log('jogging', '2026-11-13', 30, 'q'),
      log('weight-training', '2026-11-12'),
    ];
    expect(state({ target: 10, unit: 'km', activityTypeId: 'jogging' }, input(logs))).toEqual([10, true]);
    expect(state({ target: 5 }, input(logs))).toEqual([3, false]);
    expect(state({ kind: 'once', target: 8, activityTypeId: 'jogging' }, input(logs))).toEqual([7.5, false]);
    expect(state({ kind: 'once', target: 7, activityTypeId: 'jogging' }, input(logs))).toEqual([7, true]);
    expect(state({ kind: 'once', target: 7, activityTypeId: 'swimming' }, input(logs))).toEqual([0, false]);
  });

  it('counts good weeks in any order, so a missed one takes nothing away', () => {
    const logs = [
      log('jogging', '2026-11-03'),
      log('weight-training', '2026-11-04'),
      log('jogging', '2026-11-10'),
      log('jogging', '2026-11-17'),
      log('weight-training', '2026-11-19'),
    ];
    expect(state({ kind: 'weeks', target: 2, per: 2 }, input(logs))).toEqual([2, true]);
    expect(state({ kind: 'weeks', target: 4, activityTypeId: 'jogging' }, input(logs))).toEqual([3, false]);
    expect(state({ kind: 'weeks', target: 3, both: true }, input(logs))).toEqual([2, false]);
  });

  it('knows steps of a skill and a tick of their own', () => {
    expect(state({ kind: 'step', stepId: 'a' }, input([], { steps: new Set(['a']) }))).toEqual([1, true]);
    expect(state({ kind: 'step', stepId: 'a' }, input([]))).toEqual([0, false]);
    expect(state({ kind: 'own', text: 'x' }, input([]))).toEqual([0, false]);
    expect(state({ kind: 'own', text: 'x', doneOn: '2026-11-20' }, input([]))).toEqual([1, true]);
  });

  it('plays the first one that is open', () => {
    const list = [song({ id: 'a', kind: 'own', doneOn: '2026-11-20' }), song({ id: 'b' }), song({ id: 'c' })];
    expect(playing(songStates(list, input([])))?.song.id).toBe('b');
    expect(playing([])).toBeUndefined();
  });

  it('says what adds up and which sport it is', () => {
    expect(songGoal(song({ unit: 'reps', exerciseId: 'push-up', target: 50 }), input([]))).toMatchObject({
      kind: 'number',
      exerciseId: 'push-up',
    });
    expect(songGoal(song({ kind: 'weeks' }), input([]))).toBeUndefined();
    expect(songSport(song({ activityTypeId: 'jogging' }))).toBe('jogging');
    expect(songSport(song({}))).toBeUndefined();
  });
});

describe('suggested songs (#347)', () => {
  const run = (target: number, done = 0): SongBasis => ({
    sessions: 3,
    sport: { id: 'jogging', perWeek: 2 },
    number: {
      goal: { id: 'g', kind: 'year', year: 2027, unit: 'km', target, activityTypeIds: ['jogging'] },
      done,
    },
  });
  const targets = (b: SongBasis) => suggestSongs(b).flatMap((s) => (s.kind === 'total' ? [s.target] : []));

  it('follow the person’s own amount: 100 km and 300 km are different set lists', () => {
    expect(targets(run(100))).toEqual([5, 15, 30]);
    expect(targets(run(300))).toEqual([15, 45, 90]);
    // What is behind them is no song any more.
    expect(targets(run(300, 80))).toEqual([90, 150, 220]);
    expect(
      targets({
        sessions: 3,
        number: { goal: { id: 'g', kind: 'number', exerciseId: 'x', target: 1, since: '' }, done: 0 },
      }),
    ).toEqual([]);
  });

  it('never ask for more sessions a week than the goal does', () => {
    for (const sessions of [1, 2, 5])
      for (const s of suggestSongs({ sessions })) if (s.kind === 'weeks') expect(s.per).toBe(sessions);
    expect(suggestSongs({ sessions: 3, both: true })[0]).toEqual({ kind: 'weeks', target: 1, both: true });
  });

  it('take the way to a big day, the steps of a skill and a sport’s own rhythm', () => {
    const day = suggestSongs({ sessions: 3, sport: { id: 'jogging', perWeek: 2 }, way: [8, 9, 9, 10, 12, 14] });
    expect(day.map((s) => [s.kind, s.target])).toEqual([
      ['once', 8],
      ['weeks', 3],
      ['once', 10],
      ['once', 14],
    ]);
    expect(suggestSongs({ sessions: 3, steps: ['a', 'b', 'c', 'd', 'e', 'f'] }).at(-1)).toEqual({
      kind: 'step',
      stepId: 'f',
    });
    expect(suggestSongs({ sessions: 3, sport: { id: 'yoga', perWeek: 1 } }).map((s) => s.target)).toEqual([
      2, 3, 8, 12,
    ]);
    expect(suggestSongs({ sessions: 3, sport: { id: 'yoga', perWeek: 1 } }, 2)[0]?.target).toBe(4);
  });

  it('fit into the weeks that are left', () => {
    expect(suggestSongs({ sessions: 2, weeksLeft: 3 }).map((s) => s.target)).toEqual([1, 6]);
  });
});

describe('a set list worked out anew (#347)', () => {
  const states = songStates(
    [
      song({ id: 'done', kind: 'own', text: 'a', doneOn: '2026-11-20' }),
      song({ id: 'old', target: 50 }),
      song({ id: 'mine', target: 7, mine: true }),
    ],
    input([]),
  );
  it('keeps what is done and what the person wrote, and drops an old suggestion', () => {
    let n = 0;
    const list = renewSongs(
      states,
      [
        { kind: 'total', target: 9 },
        { kind: 'total', target: 7 },
      ],
      () => `n${n++}`,
      8,
    );
    expect(list.map((s) => s.id)).toEqual(['done', 'n0', 'mine']);
    expect(renewSongs(states, [{ kind: 'total', target: 9 }], () => 'n', 2).map((s) => s.id)).toEqual(['n', 'mine']);
  });
});
