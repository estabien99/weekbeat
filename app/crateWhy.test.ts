import { describe, expect, it } from 'vitest';
import type { PlannedSession, Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { crateOf, sportRecord } from './crate.ts';
import { byWhy, crateWhy, forYou, pickOfWeek } from './crateWhy.ts';
import { reasonText } from './reasonText.ts';

// 16.11.2026 is a Monday.
const plan = (activityTypeId: string, day: string): PlannedSession => ({
  id: day,
  profileId: 'p-a',
  activityTypeId,
  start: `${day}T18:00`,
  durationMin: 60,
  status: 'accepted',
  why: { de: '', en: '' },
});
const input = (over: Partial<Profile> = {}, planned: PlannedSession[] = [], today = '2026-11-16') => {
  const p = profile({ goals: [{ kind: 'sessions', target: 3 }], game: { enabled: true }, ...over });
  return {
    profile: p,
    today,
    runs: [],
    gear: [],
    world: { logs: [], planned, blocks: [], enrollments: [], profiles: [p], coop: false },
  };
};
const FITTER = { id: 'a', kind: 'fitter' as const, since: '2026-11-02' };
const act = (id: string) => sportRecord(activityCatalogue.find((a) => a.id === id)!);

describe('why a record is worth a look (#320)', () => {
  it('starts with what the goal still asks of this week', () => {
    const now = input({ hobbies: ['hiking'], aim: FITTER }, [plan('hiking', '2026-11-21')]);
    expect(crateWhy(act('weight-training'), now)).toEqual({ kind: 'part', part: 'strength', open: true });
    expect(crateWhy(act('jogging'), now)).toEqual({ kind: 'part', part: 'endurance', open: false });
    expect(crateWhy(act('archery'), now)).toBeUndefined();
  });

  it('says which session of the week a skill goes with, and claims nothing else', () => {
    const now = input({ hobbies: ['hiking', 'mtb'] }, [plan('mtb', '2026-11-19')]);
    const saddle = crateOf(now).short.find((r) => r.id === 'journey:out-of-the-saddle')!;
    expect(crateWhy(saddle, now)).toMatchObject({ activity: { id: 'mtb' }, aim: false, session: { id: '2026-11-19' } });
    const later = input({ hobbies: ['mtb'] });
    expect(crateWhy(saddle, later)).toEqual({ kind: 'goes', activity: act('mtb').activity, aim: false });
  });

  it('puts the sport the goal is about before the others', () => {
    const aim = { ...FITTER, kind: 'sport' as const, activityTypeId: 'mtb' };
    const now = input({ hobbies: ['hiking', 'mtb'], aim }, [plan('hiking', '2026-11-19')]);
    const best = byWhy(crateOf(now).short, now)[0]!;
    expect(crateWhy(best, now)).toMatchObject({ kind: 'goes', activity: { id: 'mtb' }, aim: true });
  });

  it('shows another pick week by week, each with a reason, and never one that needs something', () => {
    const picks = ['16', '23', '30'].map((d) =>
      pickOfWeek(input({ hobbies: ['jogging'], aim: FITTER }, [], `2026-11-${d}`)),
    );
    expect(new Set(picks.map((p) => p!.id)).size).toBe(3);
    for (const p of picks) {
      expect(crateWhy(p!, input({ hobbies: ['jogging'], aim: FITTER }))).toBeDefined();
      expect(p).not.toHaveProperty('missing');
    }
  });

  it('fills the first covers with different kinds and leaves the pick out, everything else follows', () => {
    const now = input({ hobbies: ['jogging'], aim: FITTER });
    const list = forYou(now);
    const front = list.slice(0, 4);
    expect(front.map((r) => r.kind)).toEqual(expect.arrayContaining(['journey', 'routine', 'sport']));
    expect(front.map((r) => r.id)).not.toContain(pickOfWeek(now)!.id);
    expect(list.map((r) => r.id)).toEqual(expect.arrayContaining(crateOf(now).you.map((r) => r.id)));
    expect(new Set(list.map((r) => r.id)).size).toBe(list.length);
  });
});

it('leaves out the name and day that stand right above a reason', () => {
  const why = { de: 'Bouldern am Dienstag: war zuletzt nicht dran.', en: 'Bouldering on Tuesday: well spread.' };
  expect(reasonText(why, 'de')).toBe('War zuletzt nicht dran.');
  expect(reasonText(why, 'en')).toBe('Well spread.');
  expect(reasonText({ de: 'Deine Wahl.', en: 'Your choice.' }, 'de')).toBe('Deine Wahl.');
  expect(reasonText({ de: 'Bouldern am Dienstag.', en: '' }, 'de')).toBeUndefined();
});
