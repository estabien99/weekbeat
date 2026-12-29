import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { JourneyRun, LoggedActivity, PracticeSet, Profile } from '../model/types.ts';
import { profile } from '../planner/fixtures.ts';
import { PAIRS, pairBadges, pairHas, pairStates, type PairInput } from './pairs.ts';

const run = (journeyId: string, over: Partial<JourneyRun> = {}): JourneyRun => ({
  id: journeyId,
  profileId: 'p-a',
  journeyId,
  startedOn: '2026-10-01',
  ...over,
});
const known = (journeyId: string, count: number) =>
  run(journeyId, {
    knownStepIds: journeys
      .find((j) => j.id === journeyId)!
      .steps.slice(0, count)
      .map((s) => s.id),
  });
const ride = (day: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: day,
  profileId: 'p-a',
  activityTypeId: 'mtb',
  start: `${day}T18:00`,
  durationMin: 60,
  source: 'manual',
  ...over,
});
const FOUR = ['2026-10-06', '2026-10-13', '2026-11-03', '2026-11-10'].map((d) => ride(d));
const of = (over: Partial<PairInput> = {}, person: Partial<Profile> = {}): PairInput => ({
  profile: profile(person),
  journeys,
  runs: [known('trunk', 2)],
  sets: [],
  blocks: [],
  sessions: [],
  logs: FOUR,
  exercises: exerciseLibrary,
  catalogue: activityCatalogue,
  today: '2026-11-18',
  ...over,
});
const wheels = (input: PairInput) => pairStates(input).find((s) => s.pair.id === 'trunk-wheels')!;

describe('two things together', () => {
  it('names journeys and activities that exist, each journey but swimming in some pair', () => {
    for (const p of PAIRS) {
      for (const id of p.journeyIds) expect(journeys.map((j) => j.id)).toContain(id);
      for (const id of p.activityIds ?? []) expect(activityCatalogue.map((a) => a.id)).toContain(id);
      expect(activityCatalogue.some((a) => pairHas(p, a))).toBe(true);
    }
    const paired = new Set(PAIRS.flatMap((p) => p.journeyIds));
    expect(journeys.map((j) => j.id).filter((id) => !paired.has(id))).toEqual(['swimming']);
  });

  it('opens on the day both are there, gaps between the weeks or not', () => {
    expect(wheels(of())).toMatchObject({ journeyId: 'trunk', weeks: { done: 4 }, openedOn: '2026-11-10' });
    expect(pairBadges(of()).map((b) => [b.key, b.earnedAt])).toEqual([['pair:trunk-wheels', '2026-11-10']]);
  });

  it('needs both halves', () => {
    expect(wheels(of({ runs: [known('trunk', 1)] }))).not.toHaveProperty('openedOn');
    expect(wheels(of({ runs: [] }))).toMatchObject({ skill: { done: 0, target: 2 }, weeks: { done: 4 } });
    expect(wheels(of({ logs: FOUR.slice(1) }))).toMatchObject({ skill: { done: 2 }, weeks: { done: 3 } });
    expect(pairBadges(of({ logs: FOUR.slice(1) }))).toEqual([]);
  });

  it('waits for the skill when the weeks are there first', () => {
    const steps = journeys.find((j) => j.id === 'trunk')!.steps;
    const tests = steps.slice(0, 2).flatMap((s, i): PracticeSet[] =>
      ['11', '14'].map((d, n) => ({
        id: `${s.id}${d}`,
        profileId: 'p-a',
        exerciseId: s.exerciseId,
        at: `2026-11-${Number(d) + i * 3}T08:00`,
        reps: 5 + n,
        test: true,
        source: 'tap',
      })),
    );
    expect(wheels(of({ runs: [run('trunk')], sets: tests })).openedOn).toBe('2026-11-17');
  });

  it('counts a week once, and neither other people, paused days, breaks nor what is still to come', () => {
    const weeks = (logs: LoggedActivity[], person?: Partial<Profile>) => wheels(of({ logs }, person)).weeks.done;
    expect(weeks([ride('2026-11-10'), ride('2026-11-11'), ride('2026-11-15')])).toBe(1);
    expect(weeks([ride('2026-11-10', { profileId: 'p-b' })])).toBe(0);
    expect(weeks([ride('2026-11-10', { activityTypeId: 'yoga' })])).toBe(0);
    expect(weeks([ride('2026-11-10', { micro: true, durationMin: 5 })])).toBe(0);
    expect(weeks([ride('2026-11-25')])).toBe(0);
    expect(weeks(FOUR, { pauses: [{ from: '2026-11-02', to: '2026-11-08' }] })).toBe(3);
  });

  it('stays open when the goal or the hobbies change', () => {
    expect(wheels(of({}, { goals: [{ kind: 'sessions', target: 7 }], hobbies: [] })).openedOn).toBe('2026-11-10');
  });
});
