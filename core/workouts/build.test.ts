import { gearOf } from './build.ts';
import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { newOwnExercise } from '../model/exercises.ts';
import {
  EQUIPMENT,
  MUSCLE_GROUPS,
  type MuscleGroup,
  type PlannedSession,
  type WorkoutTemplate,
} from '../model/types.ts';
import { buildWorkout, recentWorkouts, suggestWorkouts, swapOptions, usableExercises } from './build.ts';
import { intervalMinutes, intervalPhases, intervalsOf, minutePhases, phaseAt } from './intervals.ts';
import { roleOf, roundsOf } from './mix.ts';
import { WORKOUT_TEMPLATES } from './templates.ts';

const byId = (id: string) => WORKOUT_TEMPLATES.find((t) => t.id === id)!;
const now = new Date('2026-11-30T10:00:00');

describe('workout templates', () => {
  it('have unique ids, names in both languages and valid fields', () => {
    expect(new Set(WORKOUT_TEMPLATES.map((t) => t.id)).size).toBe(WORKOUT_TEMPLATES.length);
    const catalogue = new Set(activityCatalogue.map((a) => a.id));
    for (const t of WORKOUT_TEMPLATES) {
      expect(t.name.de && t.name.en).toBeTruthy();
      expect(catalogue).toContain(t.activityTypeId);
      for (const g of t.slots) expect(MUSCLE_GROUPS).toContain(g);
      for (const q of t.equipment) expect(EQUIPMENT).toContain(q);
    }
  });

  it('each build a workout from the library', () => {
    for (const t of WORKOUT_TEMPLATES)
      expect(buildWorkout(t, exerciseLibrary, knowledgeRules).exerciseIds.length).toBeGreaterThan(2);
  });
});

describe('buildWorkout', () => {
  it('fills the core round slot by slot, most focused exercise first', () => {
    expect(buildWorkout(byId('core-round'), exerciseLibrary, knowledgeRules)).toEqual({
      templateId: 'core-round',
      exerciseIds: ['bicycle-crunch', 'heel-touches', 'bird-dog', 'butterfly-superman', 'glute-bridge'],
      missing: ['lowerBack'],
    });
  });

  it('works every region of the body once in the full-body workout', () => {
    const w = buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules);
    expect(w.exerciseIds).toEqual([
      'lunge',
      'glute-bridge',
      'push-up',
      'butterfly-superman',
      'scapular-push-up',
      'chair-dip',
      'bicycle-crunch',
    ]);
    expect(w.missing).toEqual([]);
  });

  it('is deterministic and independent of input order', () => {
    const t = byId('full-body');
    expect(buildWorkout(t, [...exerciseLibrary].reverse(), knowledgeRules)).toEqual(
      buildWorkout(t, exerciseLibrary, knowledgeRules),
    );
  });

  it('never uses an exercise twice', () => {
    for (const t of WORKOUT_TEMPLATES) {
      const ids = buildWorkout(t, exerciseLibrary, knowledgeRules).exerciseIds;
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('is empty without a sourced dose', () => {
    expect(buildWorkout(byId('core-round'), exerciseLibrary, [])).toEqual({
      templateId: 'core-round',
      exerciseIds: [],
      missing: ['abs', 'obliques', 'lowerBack', 'upperBack', 'glutes'],
    });
  });

  it('uses own exercises that fit, e.g. one for the lower back', () => {
    const own = newOwnExercise(
      { name: 'Good morning', category: 'strength', primary: ['lowerBack', 'hamstrings'], equipment: ['none'] },
      now,
      undefined,
      'own-good-morning',
    );
    const w = buildWorkout(byId('core-round'), [...exerciseLibrary, own], knowledgeRules);
    expect(w.exerciseIds).toContain('own-good-morning');
    expect(w.missing).toEqual([]);
  });
});

describe('usableExercises', () => {
  const t: WorkoutTemplate = {
    id: 't',
    name: { de: 't', en: 't' },
    summary: { de: 't', en: 't' },
    slots: ['abs'],
    categories: ['core', 'strength'],
    equipment: [],
    activityTypeId: 'bodyweight-moderate',
  };
  const ids = usableExercises(t, exerciseLibrary, knowledgeRules).map((e) => e.id);

  it('leaves out holds, which have no sourced dose yet', () => {
    for (const id of ['plank', 'side-plank', 'hollow-hold', 'wall-sit', 'high-plank']) expect(ids).not.toContain(id);
  });

  it('leaves out equipment the template does not allow', () => {
    expect(ids).not.toContain('chair-dip');
    expect(ids).not.toContain('superman'); // needs a mat
  });

  it('offers the main exercise, not its easier variant', () => {
    expect(ids).toContain('push-up');
    expect(ids).not.toContain('knee-push-up');
  });

  it('offers the main exercise, not its harder or same-level variants', () => {
    for (const id of ['wide-push-up', 'close-grip-push-up', 'three-point-push-up']) expect(ids).not.toContain(id);
    const chair = usableExercises({ ...t, equipment: ['chair'] }, exerciseLibrary, knowledgeRules).map((e) => e.id);
    expect(chair).toContain('push-up');
    expect(chair).not.toContain('decline-push-up');
  });

  it('leaves out steps that belong to a journey only (#139)', () => {
    for (const id of ['pike-push-up', 'plank-reach']) expect(ids).not.toContain(id);
  });

  it('leaves out categories without a dose rule', () => {
    expect(usableExercises({ ...t, categories: ['mobility'] }, exerciseLibrary, knowledgeRules)).toEqual([]);
  });
});

describe('workouts to pick from (#155)', () => {
  const suggest = (over: Partial<Parameters<typeof suggestWorkouts>[0]> = {}) =>
    suggestWorkouts({
      templates: WORKOUT_TEMPLATES,
      exercises: exerciseLibrary,
      rules: knowledgeRules,
      worked: new Set(),
      ...over,
    });
  const ids = (list: ReturnType<typeof suggest>) => list.map((s) => s.template.id);

  it('the short one has an exercise each for legs, back and pushing', () => {
    expect(buildWorkout(byId('short-three'), exerciseLibrary, knowledgeRules)).toMatchObject({
      exerciseIds: ['lunge', 'butterfly-superman', 'push-up'],
      missing: [],
    });
  });

  it('workouts with gear use it first, and the one without equipment needs none', () => {
    const equipment = (id: string) =>
      buildWorkout(byId(id), exerciseLibrary, knowledgeRules).exerciseIds.map(
        (x) => exerciseLibrary.find((e) => e.id === x)!.equipment,
      );
    expect(equipment('no-equipment').flat()).toEqual(Array(6).fill('none'));
    for (const t of WORKOUT_TEMPLATES.filter((x) => x.gear)) {
      expect(equipment(t.id).filter((q) => q.includes(t.gear!)).length).toBeGreaterThan(2);
    }
  });

  it('offers what the week lacks first, short ones first with little time, special gear last', () => {
    expect(ids(suggest())[0]).toBe('full-body');
    expect(ids(suggest({ littleTime: true }))[0]).toBe('short-three');
    const gear = suggest().map((s) => !!s.template.gear);
    expect(gear).toEqual([...gear].sort());
    // Upper body and abs are done: legs fit best and the reason names them.
    const best = suggest({ worked: new Set(['chest', 'upperBack', 'shoulders', 'arms', 'abs']) })[0]!;
    expect(best.fresh).toEqual(['glutes', 'quads', 'hamstrings', 'calves']);
  });

  it('treats gear the household has like any other workout (#201)', () => {
    const owned = ['dumbbell' as const];
    const list = suggest({ owned });
    const lacking = list.map((s) => s.template.gear !== undefined && s.template.gear !== 'dumbbell');
    expect(lacking).toEqual([...lacking].sort());
    expect(ids(list).indexOf('full-body-dumbbell')).toBeLessThan(ids(list).indexOf('no-equipment'));
    // The bar takes the open step of the pull-up journey into the workout; without a bar it stays out.
    const step = exerciseLibrary.find((e) => e.id === 'inverted-row')!;
    expect(suggest({ step, owned: ['pullUpBar'] })[0]!.built.exerciseIds[0]).toBe('inverted-row');
    expect(suggest({ step }).flatMap((s) => s.built.exerciseIds)).not.toContain('inverted-row');
    // And a dumbbell squat can take the place of the lunge.
    const swaps = swapOptions(
      'lunge',
      ['lunge', 'superman', 'push-up'],
      byId('short-three'),
      exerciseLibrary,
      knowledgeRules,
      owned,
    );
    expect(swaps.map((e) => e.id)).toContain('goblet-squat');
  });

  it('starts with the journey step where it fits', () => {
    const step = exerciseLibrary.find((e) => e.id === 'knee-push-up')!;
    expect(suggest({ step })[0]!.built.exerciseIds[0]).toBe('knee-push-up');
  });

  it('swaps an exercise for one that works the same muscles, variants first', () => {
    const w = buildWorkout(byId('full-body'), exerciseLibrary, knowledgeRules).exerciseIds;
    const swaps = (id: string) =>
      swapOptions(id, w, byId('full-body'), exerciseLibrary, knowledgeRules).map((e) => e.id);
    expect(swaps('push-up')).toEqual([
      'close-grip-push-up',
      'decline-push-up',
      'knee-push-up',
      'three-point-push-up',
      'wide-push-up',
    ]);
    expect(swaps('lunge')).toContain('prisoner-squat');
    expect(swaps('lunge')).not.toContain('glute-bridge'); // already in it
    expect(swaps('lunge')).not.toContain('goblet-squat'); // needs a dumbbell
    expect(swaps('unknown')).toEqual([]);
    // The short workout keeps its legs, and never gets two kinds of push-up.
    const short = ['lunge', 'superman', 'push-up'];
    const inShort = (id: string) =>
      swapOptions(id, short, byId('short-three'), exerciseLibrary, knowledgeRules).map((e) => e.id);
    expect(inShort('lunge')).toEqual(['prisoner-squat', 'reverse-lunge', 'split-squat', 'sumo-squat']);
    expect(inShort('superman')).toEqual(['arm-raises-tyi', 'butterfly-superman', 'reverse-snow-angel']);
  });
});

describe('taking turns (#230)', () => {
  /** The same workout again and again, each knowing the ones before. */
  const series = (id: string, times: number) => {
    const recent: string[][] = [];
    for (let i = 0; i < times; i++)
      recent.unshift(buildWorkout(byId(id), exerciseLibrary, knowledgeRules, recent).exerciseIds);
    return recent.reverse();
  };
  const primary = new Map(exerciseLibrary.map((e) => [e.id, e.primary]));

  it('never gives the same workout twice in a row, and keeps its length, its groups and its gear', () => {
    for (const t of WORKOUT_TEMPLATES.filter((w) => !w.timed)) {
      const first = buildWorkout(t, exerciseLibrary, knowledgeRules);
      const all = series(t.id, 10);
      expect(all[0]).toEqual(first.exerciseIds);
      const gear = (ids: string[]) =>
        ids.filter((id) => t.gear && exerciseLibrary.find((e) => e.id === id)!.equipment.includes(t.gear)).length;
      const needed = t.slots.filter((g) => !first.missing.includes(g));
      all.forEach((ids, i) => {
        if (i > 0) expect(new Set(ids), t.id).not.toEqual(new Set(all[i - 1]));
        expect(new Set(ids).size).toBe(first.exerciseIds.length);
        expect(gear(ids)).toBe(gear(first.exerciseIds));
        const worked = new Set(ids.flatMap((id) => primary.get(id)!));
        for (const g of needed) expect(worked, `${t.id} ${g}`).toContain(g);
      });
    }
  });

  it('comes back to what was used longest ago', () => {
    // Five leg exercises fit, so the sixth workout starts over.
    const legs = series('short-three', 6).map((ids) => ids[0]);
    expect(new Set(legs.slice(0, 5)).size).toBe(5);
    expect(legs[5]).toBe(legs[0]);
  });

  it('changes the upper body too without gear, at the length it had (#105)', () => {
    const at = (id: string, group: MuscleGroup) =>
      new Set(series(id, 6).map((ids) => ids[byId(id).slots.indexOf(group)])).size;
    for (const g of ['chest', 'upperBack', 'shoulders', 'arms'] as const)
      expect(at('full-body', g), g).toBeGreaterThanOrEqual(3);
    const lengths = WORKOUT_TEMPLATES.filter((t) => !t.gear && !t.timed && !t.rounds).map((t) => [
      t.id,
      series(t.id, 1)[0]!.length,
    ]);
    expect(Object.fromEntries(lengths)).toEqual({
      'core-round': 5,
      'full-body': 7,
      'upper-core': 6,
      'legs-glutes': 5,
      'mobility-round': 6,
      'short-three': 3,
      'no-equipment': 6,
    });
  });

  it('lets push-ups of the same level take turns, never two kinds in one workout and never a harder one (#105)', () => {
    const family = exerciseLibrary.filter((e) => e.id === 'push-up' || e.variantOf === 'push-up').map((e) => e.id);
    for (const t of WORKOUT_TEMPLATES) {
      const all = series(t.id, 12).map((ids) => ids.filter((id) => family.includes(id)));
      for (const ids of all) expect(ids.length, t.id).toBeLessThanOrEqual(1);
      for (const id of all.flat()) expect(['push-up', 'wide-push-up', 'close-grip-push-up'], t.id).toContain(id);
    }
  });

  it('brings no journey-only step and no harder variant', () => {
    const used = new Set(series('full-body', 20).flat());
    const usable = new Set(usableExercises(byId('full-body'), exerciseLibrary, knowledgeRules).map((e) => e.id));
    expect([...used].filter((id) => !usable.has(id)).sort()).toEqual(['close-grip-push-up', 'wide-push-up']);
  });

  it("reads the person's own workouts, latest first, without skipped ones and the session itself", () => {
    const s = (id: string, start: string, status: PlannedSession['status'], profileId = 'p1'): PlannedSession => ({
      id,
      profileId,
      activityTypeId: 'bodyweight-moderate',
      start,
      durationMin: 30,
      why: { de: '', en: '' },
      status,
      workout: { templateId: 'full-body', exerciseIds: [id] },
    });
    const sessions = [
      s('old', '2026-11-02T18:00', 'done'),
      s('new', '2026-11-20T18:00', 'accepted'),
      s('skipped', '2026-11-21T18:00', 'skipped'),
      s('missed', '2026-11-22T18:00', 'missed'),
      s('self', '2026-11-23T18:00', 'accepted'),
      s('other', '2026-11-23T18:00', 'done', 'p2'),
      { ...s('ride', '2026-11-24T18:00', 'done'), workout: undefined },
    ];
    expect(recentWorkouts(sessions, 'p1', 'self')).toEqual([['new'], ['old']]);
  });
});

describe('the short, hard workout (#230)', () => {
  const hard = byId('short-hard');
  const times = intervalsOf(hard, knowledgeRules)!;

  it('uses its own exercises, and none without its sourced times', () => {
    expect(buildWorkout(hard, exerciseLibrary, knowledgeRules).exerciseIds).toEqual(hard.timed!.exerciseIds);
    expect(buildWorkout(hard, exerciseLibrary, []).exerciseIds).toEqual([]);
    expect(intervalsOf(byId('short-three'), knowledgeRules)).toBeUndefined();
  });

  it('takes 11 minutes: a warm-up, five hard minutes with easy ones in between, a cool-down', () => {
    const phases = intervalPhases(times, ['a', 'b', 'c', 'd', 'e']);
    expect(intervalMinutes(times)).toBe(11);
    expect(phases.map((p) => p.kind).join(' ')).toBe('warmUp hard easy hard easy hard easy hard easy hard coolDown');
    expect(phases[2]).toEqual({ kind: 'easy', seconds: 60, exerciseId: 'b' }); // what comes next
    expect(intervalPhases(times, ['a', 'b']).flatMap((p) => (p.kind === 'hard' ? [p.exerciseId] : []))).toEqual([
      'a',
      'b',
      'a',
      'b',
      'a',
    ]);
    expect(intervalPhases(times, [])).toEqual([]);
  });

  it('knows where the clock is', () => {
    const phases = intervalPhases(times, ['a']);
    expect(phaseAt(phases, 0)).toEqual({ index: 0, leftSec: 60 });
    expect(phaseAt(phases, 59)).toEqual({ index: 0, leftSec: 1 });
    expect(phaseAt(phases, 60)).toEqual({ index: 1, leftSec: 60 });
    expect(phaseAt(phases, 659)).toEqual({ index: 10, leftSec: 1 });
    expect(phaseAt(phases, 660)).toBeUndefined();
  });

  it('is never the first suggestion, also with little time', () => {
    for (const littleTime of [true, false]) {
      const all = suggestWorkouts({
        templates: WORKOUT_TEMPLATES,
        exercises: exerciseLibrary,
        rules: knowledgeRules,
        worked: new Set(),
        littleTime,
      });
      expect(all[0]!.template.id).not.toBe('short-hard');
      expect(all.some((s) => s.template.id === 'short-hard')).toBe(true);
    }
  });
});

describe('mixed workouts (#349)', () => {
  const lib = new Map(exerciseLibrary.map((e) => [e.id, e]));
  const mix = (id: string, seed: number, level?: 'beginner' | 'advanced', recent: string[][] = []) =>
    buildWorkout(byId(id), exerciseLibrary, knowledgeRules, recent, { seed, level });
  const seeds = Array.from({ length: 400 }, (_, i) => i);
  const kinds = (id: string, level?: 'beginner') =>
    new Set(seeds.map((s) => [...mix(id, s, level).exerciseIds].sort().join())).size;

  it('make far more than fifty different ones, for beginners too', () => {
    for (const id of ['amrap', 'emom']) {
      expect(kinds(id)).toBeGreaterThan(150);
      expect(kinds(id, 'beginner')).toBeGreaterThan(50);
    }
    for (const id of ['tabata', 'short-hard']) expect(kinds(id)).toBeGreaterThan(50);
    for (const id of ['full-body', 'no-equipment', 'upper-core', 'legs-glutes', 'core-round'])
      expect(kinds(id)).toBeGreaterThan(20);
  });

  it('are the same for the same seed', () => {
    for (const t of WORKOUT_TEMPLATES) expect(mix(t.id, 7)).toEqual(mix(t.id, 7));
  });

  it('have one exercise per role that suits the clock, none twice and nothing to fetch', () => {
    for (const t of WORKOUT_TEMPLATES.filter((x) => x.rounds ?? x.timed))
      for (const seed of seeds) {
        const list = mix(t.id, seed).exerciseIds.map((id) => lib.get(id)!);
        const mixes = (t.rounds ?? t.timed)!.mixes.map((m) => m.join());
        expect(mixes).toContain(list.map(roleOf).join());
        expect(new Set(list.map((e) => e.variantOf ?? e.id)).size).toBe(list.length);
        for (const e of list) {
          expect(e.hold ?? e.journeyOnly ?? e.sides === 'each').toBe(false);
          expect(e.equipment.every((q) => q === 'none' || q === 'mat')).toBe(true);
        }
      }
  });

  it('use what is at home, one kind at a time and never for beginners or all-out bouts (#357)', () => {
    const own = ['kettlebell', 'dumbbell', 'band'] as const;
    const geared = (id: string, seed: number, level?: 'beginner' | 'advanced') => {
      const { exerciseIds } = buildWorkout(byId(id), exerciseLibrary, knowledgeRules, [], { seed, level, owned: own });
      return gearOf(exerciseIds, exerciseLibrary);
    };
    for (const id of ['amrap', 'emom']) {
      const used = seeds.map((s) => geared(id, s));
      expect(Math.max(...used.map((g) => g.length))).toBe(1);
      expect(new Set(used.flat())).toEqual(new Set(own));
      // Some still need nothing.
      expect(used.some((g) => g.length === 0)).toBe(true);
      expect(seeds.every((s) => geared(id, s, 'beginner').length === 0)).toBe(true);
    }
    expect(seeds.every((s) => geared('tabata', s).length === 0)).toBe(true);
  });

  it('take their repetitions from the sourced rule, the gentlest set for beginners', () => {
    const rule = roundsOf(byId('amrap'), knowledgeRules)!;
    const sets = new Set(seeds.map((s) => mix('amrap', s).reps!.join()));
    expect(sets).toEqual(new Set(rule.reps.map((r) => r.join())));
    for (const seed of seeds) {
      const easy = mix('amrap', seed, 'beginner');
      expect(easy.reps).toEqual(rule.reps[0]);
      for (const id of easy.exerciseIds) expect(lib.get(id)!.easierId).toBeUndefined();
    }
    expect(buildWorkout(byId('amrap'), exerciseLibrary, []).exerciseIds).toEqual([]);
  });

  it('leave out what was in the latest workout where something else fits', () => {
    for (const id of ['full-body', 'amrap'])
      for (const seed of seeds.slice(0, 60)) {
        const last = mix(id, seed);
        const next = mix(id, seed + 1, undefined, [last.exerciseIds]);
        expect(next.exerciseIds.join()).not.toBe(last.exerciseIds.join());
        const kept = next.exerciseIds.filter((x) => last.exerciseIds.includes(x));
        expect(kept.length).toBeLessThan(last.exerciseIds.length / 2);
      }
  });

  it('change by themselves after each workout', () => {
    const first = buildWorkout(byId('amrap'), exerciseLibrary, knowledgeRules).exerciseIds;
    const second = buildWorkout(byId('amrap'), exerciseLibrary, knowledgeRules, [first]).exerciseIds;
    expect(second).not.toEqual(first);
  });

  it('keep the muscle groups of a strength workout', () => {
    for (const seed of seeds.slice(0, 60)) {
      const { exerciseIds, missing } = mix('full-body', seed);
      expect(exerciseIds).toHaveLength(7);
      expect(missing).toEqual([]);
    }
  });

  it('give an EMOM a minute per exercise, in whole rounds', () => {
    const phases = minutePhases(['a', 'b', 'c', 'd'], [4, 6, 8, 10], 13);
    expect(phases).toHaveLength(12);
    expect(phases[5]).toEqual({ kind: 'hard', seconds: 60, exerciseId: 'b', reps: 6 });
    expect(minutePhases(['a', 'b'], [4, 6], 1)).toHaveLength(2);
    expect(minutePhases([], [], 10)).toEqual([]);
  });

  it('come first for a session against the clock, its own kind before', () => {
    const first = (hardKind?: string) =>
      suggestWorkouts({
        templates: WORKOUT_TEMPLATES,
        exercises: exerciseLibrary,
        rules: knowledgeRules,
        worked: new Set(),
        hardKind,
      })[0]!.template;
    for (const id of ['amrap', 'emom', 'tabata']) expect(first(id).id).toBe(id);
    expect(first('hiit').timed ?? first('hiit').rounds).toBeDefined();
    expect(first().timed ?? first().rounds).toBeUndefined();
  });
});
