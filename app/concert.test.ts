import { describe, expect, it } from 'vitest';
import type { PlannedSession, Profile, SongState } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { weekBars } from './brings.ts';
import { crateOf, sportRecord } from './crate.ts';
import { PLACES, isPlaying, placeFor, placesOf, playsAt, roomOf, ruleFor } from './concert.ts';
import { mixerOf } from './mixer.ts';
import { stageOf } from './stage.ts';
import de from './i18n/de.json';

const today = '2026-11-18';
const monday = '2026-11-16';
const record = (id: string) => sportRecord(activityCatalogue.find((a) => a.id === id)!);

function stage(over: Partial<Profile>, sports: string[] = []) {
  const p = { ...profile({ goals: [{ kind: 'sessions', target: 3 }], ...over }), id: 'p1' };
  const planned = sports.map((activityTypeId, i): PlannedSession => ({
    id: `s${i}`,
    profileId: 'p1',
    activityTypeId,
    start: `2026-11-${19 + i}T18:00`,
    durationMin: 60,
    status: 'accepted',
    why: { de: 'x', en: 'x' },
  }));
  const world = { logs: [], planned, blocks: [], enrollments: [], profiles: [p], coop: false };
  const input = { profile: p, today, world, runs: [], sets: [] };
  const bars = weekBars(p, monday, today, { logs: [], sessions: planned });
  return { p, input, places: placesOf(p, stageOf(mixerOf(input)), bars) };
}
const aim = (kind: 'sport' | 'fitter' | 'skill' | 'open', more = {}) => ({
  aim: { id: 'a', kind, since: monday, ...more },
});
const plays = (s: ReturnType<typeof stage>) =>
  Object.fromEntries(s.places.map((p) => [p.id, [...p.pads.map((x) => x.id), ...p.by.map((e) => e.activityTypeId)]]));

describe('the instruments of a goal (#384)', () => {
  it('are what the goal needs, then a skill, and two on top', () => {
    const climb = stage({ ...aim('sport', { activityTypeId: 'bouldering' }), hobbies: ['bouldering', 'mtb'] });
    expect(climb.places.map((p) => [p.id, p.forGoal])).toEqual([
      ['sport', true],
      ['strength', true],
      ['skill', true],
      ['short', false],
      ['guest', false],
    ]);
    const fit = stage({ ...aim('fitter'), hobbies: ['mtb'] });
    expect(fit.places.map((p) => p.id)).toEqual(['endurance', 'strength', 'skill', 'short', 'guest']);
  });

  it('let every sport play where it helps, and the others as guests', () => {
    const s = stage({ ...aim('sport', { activityTypeId: 'bouldering' }), hobbies: ['bouldering', 'mtb'] }, ['mtb']);
    expect(plays(s).sport).toContain('sport:bouldering');
    expect(plays(s).strength).toEqual([]);
    expect(plays(s).guest).toEqual(['sport:mtb']);
  });

  it('put the skill first when it is the goal, and ask for no sport', () => {
    const s = stage({ ...aim('skill', { journeyId: 'push-up' }), hobbies: ['mtb'] }, ['mtb']);
    expect(s.places.map((p) => p.id)).toEqual(['skill', 'short', 'guest']);
    expect(plays(s).guest).toEqual(['sport:mtb']);
  });

  it('without a goal are simply what the person does', () => {
    const s = stage({ hobbies: ['mtb'] }, ['mtb']);
    expect(plays(s).sport).toEqual(['sport:mtb']);
    expect(s.places.find((p) => p.id === 'sport')!.activityTypeId).toBeUndefined();
  });

  it('give every record of the crate exactly one place, a quiet one of the goal first', () => {
    for (const s of [
      stage({ ...aim('sport', { activityTypeId: 'bouldering' }), hobbies: ['bouldering', 'mtb'] }),
      stage({ ...aim('fitter'), hobbies: ['mtb'] }, ['mtb']),
      stage({ hobbies: [] }),
    ])
      for (const r of Object.values(crateOf(s.input)).flat()) {
        const place = placeFor(r, s.places, s.p);
        expect(place, r.id).toBeDefined();
        expect(playsAt(r, place!, s.places, s.p)).toBe(true);
      }
    const fit = stage({ ...aim('fitter'), hobbies: ['mtb'] }, ['mtb']);
    expect(placeFor(record('weight-training'), fit.places, fit.p)?.id).toBe('strength');
    expect(isPlaying(fit.places.find((p) => p.id === 'strength')!)).toBe(false);
  });

  it('say why with a rule from the knowledge base', () => {
    const rules = (s: ReturnType<typeof stage>) => s.places.map((p) => ruleFor(p, s.p)?.id);
    const climb = stage({ ...aim('sport', { activityTypeId: 'bouldering' }), hobbies: ['bouldering'] });
    expect(rules(climb)).toEqual([undefined, 'climbing-strength-support', undefined, undefined, undefined]);
    const who = 'who-weekly-targets-adults';
    expect(rules(stage({ ...aim('fitter'), hobbies: ['mtb'] }))).toEqual([who, who, undefined, undefined, undefined]);
  });

  it('have a name each', () => {
    expect(Object.keys(de.stage.place).sort()).toEqual([...PLACES].sort());
  });
});

describe('the rooms on the way', () => {
  const song = (finished: boolean) => ({ finished }) as SongState;
  it('open with every finished small goal, whatever the order, and start anew with a new goal', () => {
    expect(roomOf([])).toMatchObject({ n: 1, stop: 'rehearsal' });
    expect(roomOf([song(false), song(true), song(false)])).toMatchObject({ n: 2, stop: 'garage' });
    expect(roomOf(Array.from({ length: 12 }, () => song(true)))).toMatchObject({ n: 13, stop: 'world', concert: 3 });
  });
});
