import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { FANS, OCCASION_FANS, type Fan, type LoggedActivity, type Profile } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { comment, dayNumber, fansTalk, hasAudience, newsOfToday, spoken } from './audience.ts';
import type { BadgeData } from './badges.ts';
import de from './i18n/de.json';
import en from './i18n/en.json';

const t = ((key: string) =>
  key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], de)) as TFunction;
// 2.11.2026 is a Monday.
const day = (n: number) => new Date(Date.UTC(2026, 10, 2 + n)).toISOString().slice(0, 10);
const log = (n: number, activityTypeId = 'jogging'): LoggedActivity => ({
  id: `${n}`,
  profileId: 'p-a',
  activityTypeId,
  start: `${day(n)}T18:00`,
  durationMin: 45,
  source: 'manual',
});
const person = (over: Partial<Profile> = {}) => profile({ goals: [{ kind: 'sessions', target: 2 }], ...over });
const data = (logs: LoggedActivity[], p: Profile): BadgeData => ({
  gameMode: 'solo',
  people: [p],
  logs,
  planned: [],
  enrollments: [],
  blocks: [],
  sets: [],
  runs: [],
});
const news = (logs: LoggedActivity[], today: number, p = person()) => newsOfToday(p, data(logs, p), day(today));
const plain = { game: { enabled: false } };

describe('texts of the audience (#395)', () => {
  it.each([
    ['de', de],
    ['en', en],
  ])('gives everybody a name, lines in both tones and a hint (%s)', (_, texts) => {
    for (const id of FANS) {
      expect(Object.keys(texts.fans.who[id])).toEqual(['name', 'kind', 'about']);
      for (const tone of ['light', 'cheeky'] as const) expect(texts.fans.lines[id][tone].length).toBeGreaterThan(1);
    }
    for (const id of OCCASION_FANS) expect(texts.fans.hints[id]).toBeTruthy();
  });

  it('does not repeat the line of a rest day on fixed weekdays', () => {
    const lines = de.jokes.rest.light;
    for (const every of [[0, 2, 4, 6], [1, 3], [6]]) {
      const four = [0, 7, 14, 21].flatMap((w) => every.map((d) => lines[dayNumber(day(w + d)) % lines.length]));
      expect(new Set(four).size).toBeGreaterThan(3);
      expect(four.every((l, i) => i === 0 || l !== four[i - 1])).toBe(true);
    }
  });
});

describe('who speaks (#395)', () => {
  const fans: Fan[] = [{ id: 'gerda' }, { id: 'kalle', on: day(0) }, { id: 'toni', on: day(7) }];

  it('gives everybody a turn before the next round, with another line', () => {
    const six = [0, 1, 2, 3, 4, 5].map((n) => comment(t, person(), fans, n, 'Yoga')!);
    expect(six.slice(0, 3).map((c) => c.id)).toEqual(['gerda', 'kalle', 'toni']);
    expect(new Set(six.map((c) => c.text)).size).toBe(6);
  });

  it('says the activity the way people do', () => {
    expect(spoken('Körpergewichtstraining, moderat')).toBe('Körpergewichtstraining');
    expect(spoken('Tanzen (z. B. Salsa, Swing)')).toBe('Tanzen');
    expect(spoken('Yoga')).toBe('Yoga');
  });

  it('lets only the houseplant speak in the plain mode', () => {
    expect(comment(t, person(plain), [], 1, 'Yoga')).toEqual({ id: 'gerda', text: de.fans.plain.light[1] });
  });

  it('is silent when the audience or the humour is off', () => {
    expect(hasAudience({})).toBe(true);
    expect(fansTalk({})).toBe(true);
    for (const off of [{ audience: false }, { humour: 'off' as const }]) {
      expect(comment(t, person(off), fans, 1, 'Yoga')).toBeUndefined();
      expect(comment(t, person({ ...off, ...plain }), [], 1, 'Yoga')).toBeUndefined();
    }
  });
});

describe('what a session brought (#395)', () => {
  it('says nothing on a day without one', () => {
    expect(news([log(0)], 1)).toBeUndefined();
  });

  it('knows new fans and badges, and the goal only on the day it is reached', () => {
    const first = news([log(0)], 0)!;
    expect(first).toMatchObject({ count: 1, activityTypeId: 'jogging', goal: false });
    expect(first.arrived.map((f) => f.id)).toEqual(['kalle']);
    expect(first.badges.map((b) => b.key)).toContain('first-session');
    const second = news([log(0), log(2)], 2)!;
    expect(second.goal).toBe(true);
    // The cushion came on the day in between.
    expect(second.arrived.map((f) => f.id)).toEqual(['knut']);
    expect(second.badges.map((b) => b.key)).not.toContain('first-session');
    expect(news([log(0), log(2), log(4)], 4)!.goal).toBe(false);
  });

  it('has neither fans nor badges in the plain mode, and only the news with the audience off', () => {
    expect(news([log(0)], 0, person(plain))).toMatchObject({ fans: [], arrived: [], badges: [] });
    const off = news([log(0)], 0, person({ audience: false }))!;
    expect(off.fans).toEqual([]);
    expect(off.badges.length).toBeGreaterThan(0);
  });
});
