import { describe, expect, it } from 'vitest';
import type { JourneyRun, Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { weekBars } from './brings.ts';
import { sportRecord, type CrateInput } from './crate.ts';
import { effectsOf, helpsAim, nextStepOf, onBar, roleOf, shelvesOf } from './shelves.ts';
import { ROLES } from './stage.ts';

const input = (over: Partial<Profile> = {}): CrateInput => {
  const p = profile({ style: 'personal', hobbies: ['mtb'], ...over });
  return {
    profile: p,
    today: '2026-11-18',
    runs: [],
    world: { logs: [], planned: [], blocks: [], enrollments: [], profiles: [p], coop: false },
  };
};
const sport = (id: string) => sportRecord(activityCatalogue.find((a) => a.id === id)!);

describe('the shelves on "Entdecken" (#342)', () => {
  it('puts every record on the shelf of its kind, and on one only', () => {
    const now = input();
    const shelves = shelvesOf(now);
    for (const role of ROLES) for (const r of shelves[role]) expect(roleOf(r, now.profile)).toBe(role);
    const all = ROLES.flatMap((r) => shelves[r].map((x) => x.id));
    expect(new Set(all).size).toBe(all.length);
    for (const role of ROLES) expect(shelves[role].length, role).toBeGreaterThan(0);
    expect(all).not.toContain('record:mtb');
    expect(roleOf(sport('cycling'), now.profile)).toBe('big');
    expect(roleOf(sport('yoga'), now.profile)).toBe('new');
  });

  it('offers no stairs and nothing for the saddle to somebody with a wheelchair sport, and arms first', () => {
    const shelves = shelvesOf(input({ hobbies: ['handbike', 'wheelchair-basketball'] }));
    const ids = ROLES.flatMap((r) => shelves[r].map((x) => x.id));
    expect(ids.some((id) => /stair-snacks|mtb-balance|out-of-the-saddle/.test(id))).toBe(false);
    // The skill made for sitting before all others (#354).
    expect(shelves.goal.slice(0, 2).map((r) => r.id)).toEqual(['journey:strong-seated', 'journey:desk-escape']);
    expect(ids).toContain('journey:bridge');
  });

  it('has two shelves in the plain mode, with every kind of sport on the first', () => {
    const shelves = shelvesOf(input({ game: { enabled: false } as Profile['game'] }));
    expect(ROLES.filter((r) => shelves[r].length > 0)).toEqual(['big', 'goal']);
    expect(shelves.big.some((r) => r.kind === 'sport')).toBe(true);
  });

  it('says what a record brings and whether it helps the goal, by the rules of the week', () => {
    const { profile: me } = input({ aim: { id: 'a', kind: 'fitter', since: '2026-11-16' } });
    const bars = weekBars(me, '2026-11-16', '2026-11-18', { logs: [], sessions: [] });
    expect(effectsOf(sport('yoga'), me)).toEqual(['strength', 'mobility']);
    expect(helpsAim(sport('hiking'), me, bars)).toBe(true);
    expect(helpsAim(sport('stretching'), me, bars)).toBe(false);
    const strength = bars.find((b) => b.id === 'strength')!;
    expect(onBar(sport('yoga'), me, strength)).toBe(true);
    expect(onBar(sport('hiking'), me, strength)).toBe(false);
  });

  it('names the next step of a skill, also where it rests, and none for a sport', () => {
    const push = shelvesOf(input()).goal.find((r) => r.id === 'journey:push-up')!;
    const run = { id: 'r', profileId: 'p-a', journeyId: 'push-up', startedOn: '2026-11-01' } as JourneyRun;
    const step = (runs: JourneyRun[]) => nextStepOf(push, { runs, sets: [] }, 'en');
    const first = step([]);
    expect(first).toBeTruthy();
    expect(step([{ ...run, resting: true }])).toBe(first);
    expect(step([{ ...run, resting: true, knownStepIds: ['incline-push-up'] }])).not.toBe(first);
    expect(nextStepOf(sport('yoga'), { runs: [], sets: [] }, 'en')).toBeUndefined();
  });
});
