import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { LoggedActivity, PlannedSession, PracticeSet } from '../model/types.ts';
import { INSTRUMENTS, type TrackInput, seasonMix, sharedDays, trackAlbums, weekTrack } from './track.ts';

// 2026-11-16 is a Monday.
const MONDAY = '2026-11-16';

let n = 0;
const log = (start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `l${++n}`,
  profileId: 'p',
  activityTypeId: 'weight-training',
  start,
  durationMin: 45,
  source: 'manual',
  ...over,
});
const session = (start: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
  id: `s${++n}`,
  profileId: 'p',
  activityTypeId: 'bouldering',
  start,
  durationMin: 60,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});
const set = (at: string, over: Partial<PracticeSet> = {}): PracticeSet => ({
  id: `x${++n}`,
  profileId: 'p',
  exerciseId: 'push-up',
  at,
  source: 'tap',
  ...over,
});
const track = (over: Partial<TrackInput> = {}) =>
  weekTrack({
    weekStart: MONDAY,
    profileIds: ['p'],
    logs: [],
    planned: [],
    sets: [],
    catalogue: activityCatalogue,
    ...over,
  });

describe('weekTrack', () => {
  it('plays planned snacks softly as one note a day, until the day has a set', () => {
    const snack = (on: string, exerciseId = 'plank') => ({ id: `k${++n}`, profileId: 'p', exerciseId, on });
    const { notes } = track({
      sets: [set('2026-11-16T08:00')],
      snacks: [
        snack('2026-11-16'),
        snack('2026-11-18'),
        snack('2026-11-18', 'push-up'),
        snack('2026-11-23'),
        { ...snack('2026-11-19'), profileId: 'other' },
      ],
    });
    expect(notes.map((x) => [x.day, x.kind, x.done, x.sets])).toEqual([
      [0, 'sets', true, 1],
      [2, 'sets', false, 2],
    ]);
    expect(notes[1]!.instrument).toBe('percussion');
  });

  it('plays a planned break softly until it is done, whatever else was practised (#288)', () => {
    const walk = { id: 'b', profileId: 'p', routineId: 'brisk-walk', on: '2026-11-18' };
    const soft = track({ snacks: [walk], sets: [set('2026-11-18T08:00')] }).notes;
    expect(soft.map((x) => [x.kind, x.done])).toEqual([
      ['sets', true],
      ['sets', false],
    ]);
    const done = log('2026-11-18T12:00', { activityTypeId: 'brisk-walking', micro: true });
    expect(track({ snacks: [walk], logs: [done] }).notes.map((x) => [x.kind, x.done])).toEqual([['micro', true]]);
  });

  it('is empty and slow for a week with nothing in it', () => {
    expect(track()).toEqual({ weekStart: MONDAY, notes: [], bpm: 72 });
  });

  it('gives every catalogue activity an instrument', () => {
    for (const a of activityCatalogue) {
      const [note] = track({ logs: [log('2026-11-16T18:00', { activityTypeId: a.id })] }).notes;
      expect(INSTRUMENTS, a.id).toContain(note!.instrument);
    }
  });

  it('keeps an activity the catalogue does not know', () => {
    expect(track({ logs: [log('2026-11-16T18:00', { activityTypeId: 'own-thing' })] }).notes).toHaveLength(1);
  });

  it('plays done sessions in full and planned ones softly, in the order of the week', () => {
    const t = track({
      logs: [log('2026-11-17T18:00')],
      planned: [session('2026-11-20T18:00'), session('2026-11-16T07:00')],
    });
    expect(t.notes.map((x) => [x.day, x.instrument, x.done])).toEqual([
      [0, 'synth', false],
      [1, 'drums', true],
      [4, 'synth', false],
    ]);
  });

  it('shows a done planned session once, with its plan', () => {
    const s = session('2026-11-18T18:00', { status: 'done' });
    const t = track({ planned: [s], logs: [log('2026-11-18T18:10', { plannedSessionId: s.id })] });
    expect(t.notes).toHaveLength(1);
    expect(t.notes[0]).toMatchObject({ done: true, planned: { id: s.id } });
  });

  it('counts logs of one session from several sources once, with the longest length', () => {
    const watch = log('2026-11-18T18:05', { source: 'garmin', durationMin: 70 });
    const t = track({ logs: [watch, log('2026-11-18T18:00', { mergedIntoId: watch.id })] });
    expect(t.notes).toHaveLength(1);
    expect(t.notes[0]!.durationMin).toBe(70);
  });

  it('leaves out what did not happen or is only a proposal', () => {
    const planned = (['proposed', 'missed', 'moved', 'skipped'] as const).map((status) =>
      session('2026-11-18T18:00', { status }),
    );
    expect(track({ planned }).notes).toEqual([]);
  });

  it('uses only the week asked for, Monday to Sunday', () => {
    const t = track({
      logs: [log('2026-11-15T23:59'), log('2026-11-16T00:00'), log('2026-11-22T23:59'), log('2026-11-23T00:00')],
      planned: [session('2026-11-23T18:00')],
      sets: [set('2026-11-15T08:00')],
    });
    expect(t.notes.map((x) => x.day)).toEqual([0, 6]);
  });

  it('finds the right day across a daylight-saving change', () => {
    // Clocks go back in the night to Sunday 25 October 2026.
    const t = track({ weekStart: '2026-10-19', logs: [log('2026-10-25T01:00'), log('2026-10-26T00:30')] });
    expect(t.notes.map((x) => x.day)).toEqual([6]);
  });

  it('turns micro sessions and a day of practice sets into percussion; tests are not sets', () => {
    const t = track({
      logs: [log('2026-11-17T12:00', { micro: true, durationMin: 4 })],
      sets: [set('2026-11-17T08:00'), set('2026-11-17T09:00'), set('2026-11-18T08:00', { test: true, reps: 9 })],
    });
    expect(t.notes.map((x) => [x.kind, x.day, x.instrument, x.sets])).toEqual([
      ['micro', 1, 'percussion', undefined],
      ['sets', 1, 'percussion', 2],
    ]);
  });

  it('holds only the people asked for', () => {
    const logs = [log('2026-11-16T18:00'), log('2026-11-16T18:00', { profileId: 'q' })];
    expect(track({ logs }).notes).toHaveLength(1);
    expect(
      track({ logs, profileIds: ['p', 'q'] })
        .notes.map((x) => x.profileId)
        .sort(),
    ).toEqual(['p', 'q']);
  });

  it('takes its tempo from the kind of activity, never from the amount', () => {
    const calm = log('2026-11-16T18:00', { activityTypeId: 'yoga' });
    const lively = (d: number) => log(`2026-11-${16 + d}T18:00`, { activityTypeId: 'bouldering' });
    const one = track({ logs: [lively(0)] }).bpm;
    expect(track({ logs: [lively(0), lively(1), lively(2)] }).bpm).toBe(one);
    expect(track({ logs: [calm] }).bpm).toBeLessThan(one);
    expect(one).toBeLessThanOrEqual(112);
  });
});

describe('trackAlbums', () => {
  const albums = (over: Partial<Parameters<typeof trackAlbums>[0]> = {}) =>
    trackAlbums({
      weekStart: MONDAY,
      profileId: 'p',
      logs: [],
      planned: [],
      sets: [],
      catalogue: activityCatalogue,
      ...over,
    });

  it('lists past weeks with something done, newest first, without gaps or the running week', () => {
    const [album, ...rest] = albums({
      logs: [
        log('2026-10-19T18:00'),
        log('2026-11-09T18:00'),
        log('2026-11-16T18:00'),
        log('2026-11-09T18:00', { profileId: 'q' }),
      ],
      planned: [session('2026-11-03T18:00')],
      sets: [set('2026-10-28T08:00')],
    });
    expect(rest).toEqual([]);
    expect(album).toMatchObject({ season: 'autumn', year: 2026 });
    expect(album!.songs.map((s) => [s.track.weekStart, s.week, s.track.notes.length])).toEqual([
      ['2026-11-09', 46, 1],
      ['2026-10-26', 44, 1],
      ['2026-10-19', 43, 1],
    ]);
  });

  it('groups by season; a winter runs over New Year', () => {
    const logs = ['2025-11-27', '2025-12-10', '2026-01-14', '2026-02-25', '2026-03-05', '2026-07-01'].map((d) =>
      log(`${d}T18:00`),
    );
    expect(albums({ logs }).map((a) => [a.season, a.year, a.songs.length])).toEqual([
      ['summer', 2026, 1],
      ['spring', 2026, 1],
      ['winter', 2025, 3],
      ['autumn', 2025, 1],
    ]);
  });

  it('takes its theme from the instrument heard most', () => {
    const logs = [
      log('2026-11-09T18:00'),
      log('2026-11-10T18:00', { activityTypeId: 'yoga' }),
      log('2026-11-12T18:00', { activityTypeId: 'stretching' }),
    ];
    expect(albums({ logs })[0]!.songs[0]!.theme).toBe('melody');
  });

  it('keeps logs of one session together over midnight between two weeks', () => {
    const watch = log('2026-11-08T23:50', { source: 'garmin' });
    const songs = albums({ logs: [watch, log('2026-11-09T00:05', { mergedIntoId: watch.id })] })[0]!.songs;
    expect(songs).toHaveLength(1);
    expect(songs[0]!.track.notes).toHaveLength(1);
  });
});

describe('seasonMix (#207)', () => {
  const mix = (over: Partial<Parameters<typeof seasonMix>[0]> = {}) =>
    seasonMix({
      season: 'summer',
      year: 2026,
      weekStart: MONDAY,
      profileIds: ['p', 'q'],
      logs: [],
      planned: [],
      sets: [],
      catalogue: activityCatalogue,
      ...over,
    });
  const logs = [
    log('2026-07-06T18:00'),
    log('2026-07-06T19:00', { profileId: 'q', activityTypeId: 'yoga' }),
    log('2026-07-08T18:00', { profileId: 'q', activityTypeId: 'yoga' }),
    log('2026-06-24T18:00', { profileId: 'q', activityTypeId: 'yoga' }),
    log('2026-10-07T18:00'),
    log('2026-07-07T18:00', { profileId: 'stranger' }),
  ];

  it('plays everyone’s weeks of the season in order, with the days two were active', () => {
    expect(mix({ logs }).map((w) => [w.track.weekStart, w.theme, w.track.notes.length, w.shared])).toEqual([
      ['2026-06-22', 'melody', 1, []],
      ['2026-07-06', 'drums', 3, [0]],
    ]);
    expect(mix({ logs, profileIds: ['p'] }).map((w) => w.track.notes.length)).toEqual([1]);
  });

  it('has nothing for a season that still runs or had no songs', () => {
    expect(mix({ logs, season: 'autumn' })).toEqual([]);
    expect(mix({ logs, season: 'spring' })).toEqual([]);
  });

  it('counts a day as shared only when both have done something', () => {
    const { notes } = track({
      profileIds: ['p', 'q'],
      logs: [log('2026-11-16T18:00'), log('2026-11-16T19:00'), log('2026-11-17T18:00')],
      planned: [session('2026-11-17T18:00', { profileId: 'q' })],
    });
    expect(sharedDays(notes)).toEqual([]);
  });
});
