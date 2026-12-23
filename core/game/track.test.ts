import { describe, expect, it } from 'vitest';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { LoggedActivity, PlannedSession, PracticeSet } from '../model/types.ts';
import { INSTRUMENTS, type TrackInput, weekTrack } from './track.ts';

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
