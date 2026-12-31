import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, PlannedSession, SessionWorkout } from '../model/types.ts';
import { buildWorkout } from './build.ts';
import { hadFewRounds, putOffBy, tiredFor } from './history.ts';
import { WORKOUT_TEMPLATES } from './templates.ts';

const byId = (id: string) => WORKOUT_TEMPLATES.find((t) => t.id === id)!;
const lib = new Map(exerciseLibrary.map((e) => [e.id, e]));
const session = (
  id: string,
  start: string,
  workout?: SessionWorkout,
  more: Partial<PlannedSession> = {},
): PlannedSession => ({
  id,
  profileId: 'me',
  activityTypeId: 'bodyweight-training',
  start,
  durationMin: 25,
  status: 'done',
  why: { de: 'x', en: 'x' },
  ...(workout ? { workout } : {}),
  ...more,
});
const full = (...exerciseIds: string[]) => ({ templateId: 'full-body', exerciseIds });
const sets = (sessionId: string, ...ids: string[]) => ids.map((exerciseId) => ({ sessionId, exerciseId }));

describe('what somebody keeps leaving out (#357)', () => {
  const swapped = { ...full('prisoner-squat', 'push-up'), swapped: ['superman'] };

  it('needs two times, and nobody else counts', () => {
    const one = session('a', '2026-11-02T18:00', swapped);
    expect([...putOffBy('me', [one], [])]).toEqual([]);
    expect([...putOffBy('me', [one, session('b', '2026-11-04T18:00', swapped, { profileId: 'sam' })], [])]).toEqual([]);
    expect([...putOffBy('me', [one, session('b', '2026-11-04T18:00', swapped)], [])]).toEqual(['superman']);
  });

  it('counts exercises without a number where two others have one, and only there', () => {
    const list = ['a', 'b'].map((id, i) =>
      session(id, `2026-11-0${i + 2}T18:00`, full('prisoner-squat', 'push-up', 'superman')),
    );
    const all = list.flatMap((s) => sets(s.id, 'prisoner-squat', 'push-up'));
    expect([...putOffBy('me', list, all)]).toEqual(['superman']);
    // Whoever writes nothing down, or hardly anything, left nothing out.
    expect(putOffBy('me', list, []).size).toBe(0);
    expect(putOffBy('me', list, sets('a', 'prisoner-squat')).size).toBe(0);
  });

  it('is over once they do it again, but not because it is planned', () => {
    const before = ['a', 'b'].map((id, i) => session(id, `2026-11-0${i + 2}T18:00`, swapped));
    const next = (status: 'accepted' | 'done') => session('c', '2026-11-06T18:00', full('superman'), { status });
    expect(putOffBy('me', [...before, next('accepted')], []).size).toBe(1);
    expect(putOffBy('me', [...before, next('done')], []).size).toBe(0);
  });

  it('comes last in every workout, but stays where nothing else fits', () => {
    const putOff = new Set(['prisoner-squat', 'superman', 'burpee']);
    for (const t of WORKOUT_TEMPLATES.filter((x) => !x.timed?.exerciseIds))
      for (let seed = 0; seed < 40; seed++) {
        const { exerciseIds } = buildWorkout(byId(t.id), exerciseLibrary, knowledgeRules, [], {
          seed,
          history: { putOff },
        });
        expect(exerciseIds.length).toBeGreaterThan(2);
        if (t.rounds) expect(exerciseIds.filter((id) => putOff.has(id))).toEqual([]);
      }
    const plain = buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules).exerciseIds;
    const without = buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules, [], {
      history: { putOff: new Set([plain[0]!]) },
    }).exerciseIds;
    expect(without).toHaveLength(plain.length);
    expect(without).not.toContain(plain[0]);
    // Everything put off is the same as nothing.
    const all = new Set(exerciseLibrary.map((e) => e.id));
    expect(
      buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules, [], { history: { putOff: all } }).exerciseIds,
    ).toEqual(plain);
  });
});

describe('the day before (#357)', () => {
  const given = { exercises: exerciseLibrary, catalogue: activityCatalogue, rules: knowledgeRules };
  const today = { id: 'now', profileId: 'me', start: '2026-11-03T18:00' };
  const ran = (start: string, activityTypeId = 'jogging'): LoggedActivity => ({
    id: start,
    profileId: 'me',
    start,
    activityTypeId,
    durationMin: 40,
    source: 'manual',
  });

  it('counts vigorous activities and workouts since yesterday, no walk and nothing older or later', () => {
    const tired = (logs: LoggedActivity[], sessions: PlannedSession[] = []) =>
      [...tiredFor(today, sessions, logs, given)].sort();
    expect(tired([ran('2026-11-02T07:00')])).toEqual(['calves', 'glutes', 'quads']);
    expect(tired([ran('2026-11-03T07:00')])).toHaveLength(3);
    expect(tired([ran('2026-11-01T20:00'), ran('2026-11-03T19:00'), ran('2026-11-02T07:00', 'brisk-walking')])).toEqual(
      [],
    );
    expect(tired([], [session('a', '2026-11-02T18:00', full('push-up'))])).toEqual(
      [...lib.get('push-up')!.primary].sort(),
    );
    expect(tired([], [session('a', '2026-11-02T18:00', full('push-up'), { status: 'skipped' })])).toEqual([]);
  });

  it('lets other muscles work against the clock, and still mixes many workouts', () => {
    const tired = tiredFor(today, [], [ran('2026-11-02T07:00')], given);
    const strain = (history?: { tired: typeof tired }) => {
      const mixes = Array.from(
        { length: 400 },
        (_, seed) => buildWorkout(byId('amrap'), exerciseLibrary, knowledgeRules, [], { seed, history }).exerciseIds,
      );
      return {
        used: mixes.flat().filter((id) => lib.get(id)!.primary.some((g) => tired.has(g))).length,
        many: new Set(mixes.map((m) => [...m].sort().join())).size,
      };
    };
    expect(strain({ tired }).used).toBeLessThan(strain().used / 4);
    expect(strain({ tired }).many).toBeGreaterThan(50);
  });
});

describe('few rounds last time (#357)', () => {
  const amrap = (rounds?: number) => ({
    templateId: 'amrap',
    exerciseIds: ['prisoner-squat'],
    ...(rounds ? { rounds } : {}),
  });
  const now = { id: 'now', profileId: 'me', start: '2026-11-10T18:00' };

  it('takes the small numbers, only after a counted last one of its kind', () => {
    const few = session('a', '2026-11-02T18:00', amrap(2));
    expect(hadFewRounds('amrap', now, [few])).toBe(true);
    expect(hadFewRounds('emom', now, [few])).toBe(false);
    expect(hadFewRounds('amrap', now, [few, session('b', '2026-11-04T18:00', amrap(6))])).toBe(false);
    expect(hadFewRounds('amrap', now, [few, session('b', '2026-11-04T18:00', amrap())])).toBe(false);
    for (let seed = 0; seed < 30; seed++)
      expect(
        buildWorkout(byId('amrap'), exerciseLibrary, knowledgeRules, [], { seed, history: { small: true } }).reps,
      ).toEqual([3, 4, 5]);
  });
});
