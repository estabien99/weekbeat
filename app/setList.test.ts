import 'fake-indexeddb/auto';
import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';
import type { Aim, LoggedActivity, PlannedSession, Profile } from '../core/index.ts';
import { WeekbeatDB, createHousehold, setAim, setSongs } from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { draftOf, saveAim, type AimFacts } from './aim.ts';
import de from './i18n/de.json' with { type: 'json' };
import { freshSongs, nextFor, onStageNow, songName, songsOf } from './setList.ts';

const i18n = createInstance();
await i18n.init({ lng: 'de', resources: { de: { translation: de } }, interpolation: { escapeValue: false } });
const t = i18n.t;

const TODAY = '2026-11-25';
const facts = (over: Partial<AimFacts> = {}): AimFacts =>
  ({ logs: [], sets: [], runs: [], sessions: [], ...over }) as AimFacts;
const aim = (over: Partial<Aim> = {}): Aim => ({ id: 'a', kind: 'fitter', since: '2026-11-02', ...over });
const me = (a: Aim, over: Partial<Profile> = {}) =>
  ({
    id: 'p',
    hobbies: ['jogging', 'weight-training'],
    goals: [{ kind: 'sessions', target: 3 }],
    aim: a,
    game: { enabled: true },
    ...over,
  }) as Profile;
const log = (on: string, distanceKm = 5) =>
  ({
    id: on,
    profileId: 'p',
    activityTypeId: 'jogging',
    start: `${on}T18:00`,
    durationMin: 40,
    distanceKm,
    source: 'manual',
  }) as LoggedActivity;
const names = (a: Aim, p: Profile, f = facts()) => freshSongs(a, p, TODAY, f).map((s) => songName(s, a, t, 'de'));

describe('the set list the app suggests (#347)', () => {
  it('speaks about the person’s own amount', () => {
    const a = aim({ kind: 'number', collectId: 'g' });
    const of = (target: number) =>
      names(
        a,
        me(a, {
          collectGoals: [{ id: 'g', kind: 'year', year: 2026, unit: 'km', target, activityTypeIds: ['jogging'] }],
        }),
      );
    expect(of(100)[0]).toContain('5');
    expect(of(300)[0]).toContain('15');
    expect(of(300).join()).toMatch(/Joggen/);
  });

  it('has small goals for every kind of goal', () => {
    const skill = journeys.find((j) => j.id === 'push-up')!;
    for (const a of [
      aim(),
      aim({ kind: 'sport', activityTypeId: 'yoga' }),
      aim({ kind: 'skill', journeyId: skill.id }),
      aim({ kind: 'week' }),
    ]) {
      const list = names(a, me(a));
      expect(list.length).toBeGreaterThan(1);
      for (const n of list) expect(n).not.toMatch(/setList|undefined|\{\{/);
    }
  });

  it('asks a lowered weekly goal for no more than that', () => {
    const a = aim({ songs: [{ id: 's', kind: 'weeks', target: 1, per: 3 }] });
    const logs = [log('2026-11-10')];
    expect(songsOf(a, me(a), TODAY, facts({ logs }))[0]?.finished).toBe(false);
    const less = me(a, { goals: [{ kind: 'sessions', target: 1 }] });
    expect(songsOf(a, less, TODAY, facts({ logs }))[0]?.finished).toBe(true);
  });

  it('keeps a finished song finished when the weekly goal goes up again (#374)', () => {
    const a = aim({ songs: [{ id: 's', kind: 'weeks', target: 1, per: 3 }] });
    const g = (target: number) => [{ kind: 'sessions' as const, target }];
    const song = (over: Partial<Profile>, logs: LoggedActivity[]) =>
      songsOf(a, me(a, over), '2026-12-09', facts({ logs }))[0]!;
    const two = (...on: string[]) => on.map((d) => log(d));
    // Three sessions a week, two from the 23rd of November, three again from the 7th of December.
    const lowered = [{ week: '2026-11-23', before: g(3) }];
    const raised = [...lowered, { week: '2026-12-07', before: g(2) }];
    const during = two('2026-12-01', '2026-12-03');
    expect(song({ goals: g(2), goalHistory: lowered }, during).finished).toBe(true);
    expect(song({ goals: g(3), goalHistory: raised }, during).finished).toBe(true);
    // Weeks that asked for three are not finished later by a lower goal.
    const earlier = song({ goals: g(2), goalHistory: lowered }, two('2026-11-10', '2026-11-12'));
    expect(earlier).toMatchObject({ finished: false, song: { per: 2 } });
  });

  it('says what plays, what was finished this week and when the next one is', () => {
    const a = aim({
      songs: [
        { id: 'x', kind: 'total', unit: 'km', target: 10, activityTypeId: 'jogging' },
        { id: 'y', kind: 'own', text: 'Zum See', doneOn: '2026-11-10' },
        { id: 'z', kind: 'once', target: 12, activityTypeId: 'jogging' },
      ],
    });
    const { now, fresh } = onStageNow(
      a,
      me(a),
      TODAY,
      '2026-11-23',
      facts({ logs: [log('2026-11-10'), log('2026-11-24')] }),
    );
    expect(now?.song.id).toBe('z');
    expect(fresh.map((s) => s.song.id)).toEqual(['x']);
    const plan = (activityTypeId: string, on: string, status = 'accepted') =>
      ({ activityTypeId, start: `${on}T18:00`, status }) as PlannedSession;
    const plans = [plan('jogging', '2026-11-24'), plan('weight-training', '2026-11-25'), plan('jogging', '2026-11-28')];
    expect(nextFor(now!, a, TODAY, plans, [])).toBe('2026-11-28');
    expect(nextFor(onStageNow(a, me(a), TODAY, '2026-11-23', facts()).states[1]!, a, TODAY, plans, [])).toBeUndefined();
  });

  it('offers longer ones for an encore', () => {
    const a = aim({
      kind: 'sport',
      activityTypeId: 'jogging',
      songs: [{ id: 'x', kind: 'total', unit: 'sessions', target: 2, activityTypeId: 'jogging' }],
    });
    const f = facts({ logs: [log('2026-11-10'), log('2026-11-12'), log('2026-11-24')] });
    const next = freshSongs(a, me(a), TODAY, f);
    expect(next[0]?.id).toBe('x');
    expect(next.length).toBeGreaterThan(1);
    expect(
      songsOf({ ...a, songs: next }, me(a), TODAY, f)
        .slice(1)
        .every((s) => !s.finished),
    ).toBe(true);
  });

  it('stays when the goal gets a day, and goes when it becomes another sport', async () => {
    const db = new WeekbeatDB('set-list');
    const { profile } = await createHousehold(db, 'H', {
      name: 'A',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    const old = aim({ kind: 'sport', activityTypeId: 'jogging' });
    await setAim(db, profile.id, old, TODAY);
    await setSongs(db, profile.id, 'a', [{ id: 'x', kind: 'own', text: 'Zum See' }]);
    const now = async () => (await db.profiles.get(profile.id))!;
    const save = async (over: object) => {
      const p = await now();
      await saveAim(db, p.id, { ...draftOf(p.aim!, p), ...over }, TODAY, { old: p.aim, before: undefined } as never);
      return (await now()).aim?.songs;
    };
    expect(await save({ until: '2027-05-01' })).toHaveLength(1);
    expect(await save({ activityTypeId: 'yoga' })).toBeUndefined();
  });
});

describe('small goals and free time (#372)', () => {
  it('asks for no more kilometres in one go than the free times allow', () => {
    const bigGoal = {
      activityTypeId: 'hiking',
      distanceKm: 25,
      date: '2027-04-10',
      from: { distanceKm: 8, durationMin: 120 },
      since: '2026-11-20',
    };
    const a = aim({ kind: 'day', until: bigGoal.date, activityTypeId: 'hiking' });
    const p = me(a, { bigGoal });
    const far = (f: AimFacts) =>
      Math.max(...freshSongs(a, p, TODAY, f).flatMap((s) => (s.kind === 'once' ? s.target! : [])));
    expect(far(facts())).toBeGreaterThan(12);
    // Three hours at 15 minutes a kilometre.
    expect(far(facts({ windows: [{ day: 6, from: '09:00', to: '12:00' }] }))).toBe(12);
  });
});
