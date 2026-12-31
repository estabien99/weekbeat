import { describe, expect, it } from 'vitest';
import { type PlannedSession, type Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { weekBars } from './brings.ts';
import type { CrateInput } from './crate.ts';
import { guideOf, type GuideKind } from './guide.ts';
import { mixerOf } from './mixer.ts';
import { modeOf } from './mode.ts';
import { stageOf } from './stage.ts';

const today = '2026-11-18';
const monday = '2026-11-16';

const session = (activityTypeId: string, day: string): PlannedSession => ({
  id: `${activityTypeId}-${day}`,
  profileId: 'p1',
  activityTypeId,
  start: `${day}T18:00`,
  durationMin: 45,
  status: 'accepted',
  why: { de: 'x', en: 'x' },
});

function guide(
  over: Partial<Profile>,
  planned: PlannedSession[] = [],
  more: Partial<CrateInput> = {},
  skip: GuideKind[] = [],
  now: { unsure?: boolean } = {},
) {
  const p = { ...profile({ hobbies: ['mtb'], ...over }), id: 'p1' };
  const input: CrateInput = {
    profile: p,
    today,
    runs: [],
    world: { logs: [], planned, blocks: [], enrollments: [], profiles: [p], coop: false },
    ...more,
  };
  const stage = stageOf(mixerOf({ ...input, runs: [], sets: [] }));
  return guideOf(input, stage, weekBars(p, monday, today, { logs: [], sessions: planned }), {
    skipped: new Set(skip),
    ...now,
  });
}
const fitter = { aim: { id: 'a', kind: 'fitter', since: monday } } satisfies Partial<Profile>;

describe('the next step on "Entdecken" (#358)', () => {
  it('starts with what the goal lacks and nothing of theirs brings, and offers only what brings it', () => {
    const g = guide(fitter, [session('mtb', '2026-11-19')])!;
    expect(g.kind).toBe('gap');
    expect(g.bar?.id).toBe('strength');
    expect(g.records.length).toBeGreaterThan(0);
    expect(g.records.length).toBeLessThanOrEqual(3);
  });

  it('leads to the week when one of their own sports brings it, not to another record', () => {
    const g = guide({ ...fitter, hobbies: ['mtb', 'weight-training'] }, [session('mtb', '2026-11-19')])!;
    expect(g.kind).toBe('week');
    expect(g.records).toEqual([]);
  });

  it('goes on with a skill, then something short, and then says that this is all', () => {
    const now = { goals: [{ kind: 'sessions' as const, target: 2 }] };
    expect(guide(now)).toMatchObject({ kind: 'skill', place: 'goal' });
    expect(guide(now, [], {}, ['skill'])).toMatchObject({ kind: 'short', place: 'small' });
    const end = guide(now, [], {}, ['skill', 'short'])!;
    expect(end.kind).toBe('stands');
    expect(end.records.length).toBeLessThanOrEqual(1);
  });

  it('asks for a sport where there is none', () => {
    expect(guide({ hobbies: [] })).toMatchObject({ kind: 'sport', place: 'big' });
  });

  it('puts the skill first when that is the goal', () => {
    const g = guide({ aim: { id: 'a', kind: 'skill', journeyId: 'push-up', since: monday } })!;
    expect(g.records.map((r) => r.id)).toEqual(['journey:push-up']);
  });

  it('comes back to that skill when another one plays while it rests, and is done once it plays', () => {
    const aim = { id: 'a', kind: 'skill' as const, journeyId: 'push-up', since: monday };
    expect(guide({ aim }, [], { runs: [{ journeyId: 'push-up', resting: true }, { journeyId: 'bridge' }] })?.kind).toBe(
      'skill',
    );
    expect(guide({ aim }, [], { runs: [{ journeyId: 'push-up' }] })?.kind).not.toBe('skill');
  });

  it('calls nothing missing while a session that is over has no answer yet', () => {
    expect(guide(fitter, [session('mtb', '2026-11-19')], {}, [], { unsure: true })?.kind).toBe('skill');
  });

  it('has only sports for sitting as an idea for somebody with a wheelchair sport', () => {
    const g = guide({ hobbies: ['handbike'] }, [], {}, ['short', 'skill'])!;
    expect(g.kind).toBe('stands');
    for (const r of g.records) expect(r.id).toMatch(/wheel/);
  });

  it('adds no idea next to a gap the person passed over', () => {
    const g = guide(fitter, [session('mtb', '2026-11-19')], {}, ['gap', 'skill', 'short']);
    expect(g).toMatchObject({ kind: 'stands', bar: { id: 'strength' }, records: [] });
  });

  it('suggests nothing during a pause, and only the skill for sitting to somebody with a wheelchair sport', () => {
    expect(guide({ pausedUntil: '2026-11-30' })).toBeUndefined();
    const g = guide({ hobbies: ['handbike'] }, [], {}, ['gap', 'sport'])!;
    expect(g.records.map((r) => r.id)).toEqual(['journey:strong-seated']);
  });
});

describe('the three modes', () => {
  it('are read from what is saved already', () => {
    const p = profile({});
    expect(modeOf({ ...p, style: 'simple' })).toBe('smart');
    expect(modeOf({ ...p, style: 'adventure' })).toBe('smart');
    expect(modeOf({ ...p, style: 'personal' })).toBe('hand');
    expect(modeOf({ ...p, style: 'personal', game: { ...p.game, enabled: false } })).toBe('simple');
  });
});
