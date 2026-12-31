import { describe, expect, it } from 'vitest';
import type { LoggedActivity, Profile, StoryState } from '../core/index.ts';
import { profile } from '../core/planner/fixtures.ts';
import { padHash } from './pathPages.ts';
import { recordHash, recordIdOf, toTry, weekNews, type NewsInput } from './weekNews.ts';

// 16.11.2026 is a Monday.
const log = (start: string, activityTypeId = 'mtb'): LoggedActivity => ({
  id: start,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin: 60,
  source: 'manual',
});
const LAST = [log('2026-11-10T18:00')];
const input = (today: string, logs: LoggedActivity[], over: Partial<NewsInput> & { p?: Partial<Profile> } = {}) => {
  const { p, ...rest } = over;
  const own = profile({ game: { enabled: true }, hobbies: ['mtb'], ...p });
  return {
    profile: own,
    today,
    runs: [],
    sets: [],
    seen: new Set<string>(),
    world: { logs, planned: [], blocks: [], enrollments: [], profiles: [own], coop: false },
    ...rest,
  };
};
const kind = (...args: Parameters<typeof input>) => weekNews(input(...args))?.kind;

describe('something new every week', () => {
  it('leaves the first week alone', () => {
    expect(
      weekNews(input('2026-11-18', [log('2026-11-17T18:00')], { p: { game: { enabled: false } } })),
    ).toBeUndefined();
  });

  it('has last week as a record from Monday to Wednesday, then something to try', () => {
    expect(kind('2026-11-16', LAST)).toBe('record');
    expect(kind('2026-11-18', LAST)).toBe('record');
    expect(kind('2026-11-19', LAST)).toBe('try');
    // Longer ago is no news.
    expect(kind('2026-11-16', [log('2026-11-01T18:00')])).toBe('try');
  });

  it('is gone once seen, and then there is the next thing', () => {
    const first = weekNews(input('2026-11-16', LAST))!;
    const second = weekNews(input('2026-11-16', LAST, { seen: new Set([first.key]) }))!;
    expect([first.kind, second.kind]).toEqual(['record', 'try']);
    expect(weekNews(input('2026-11-16', LAST, { seen: new Set([first.key, second.key]) }))).toBeUndefined();
  });

  it('says in which week a level came, each one once', () => {
    // Three sessions a week for eight weeks from 7.9.2026, a Monday.
    const day = (n: number) => new Date(Date.UTC(2026, 8, 7 + n)).toISOString().slice(0, 10);
    const logs = Array.from({ length: 24 }, (_, i) => log(`${day(7 * Math.floor(i / 3) + 2 * (i % 3))}T18:00`));
    const levels = Array.from({ length: 8 }, (_, w) => {
      const sunday = day(7 * w + 6);
      const news = weekNews(
        input(
          sunday,
          logs.filter((l) => l.start < `${sunday}T24`),
        ),
      );
      return news?.kind === 'level' ? [news.level] : [];
    }).flat();
    expect(levels.length).toBeGreaterThan(1);
    expect(levels.length).toBeLessThan(8);
    expect(new Set(levels).size).toBe(levels.length);
    expect(levels[0]).toBe(2);
  });

  it('gives the story room, and none of the game to those who like it plain', () => {
    const story = { run: {}, next: {} } as unknown as StoryState;
    expect(kind('2026-11-19', LAST, { story })).toBe('story');
    expect(kind('2026-11-16', LAST, { story, p: { game: { enabled: false } } })).toBe('try');
  });

  it('is quiet in a pause', () => {
    expect(kind('2026-11-19', LAST, { p: { pausedUntil: '2026-11-22' } })).toBeUndefined();
  });

  it('brings another kind of thing week after week, and the same one all week', () => {
    const at = (week: number, over?: Parameters<typeof input>[2]) => toTry(input('2026-11-19', LAST, over), week)!;
    const kinds = [44, 45, 46, 47].map((w) => at(w).kind);
    expect(kinds).toEqual(['journey', 'sport', 'sport', 'routine']);
    expect(at(48).id).not.toBe(at(44).id);
    // Who learns something already is not offered another skill, and simple means no new sports.
    const learning = { runs: [{ journeyId: 'push-up' }] };
    expect([44, 45, 46, 47].map((w) => at(w, learning).kind)).not.toContain('journey');
    const mode = (p: Partial<Profile>) => [44, 45, 46, 47].map((w) => toTry(input('2026-11-19', LAST, { p }), w)?.kind);
    expect(mode({ style: 'simple', game: { enabled: false } })).not.toContain('sport');
    expect(mode({ style: 'simple' })).toContain('sport');
    // By hand Weekbeat waits to be asked (#358).
    expect(mode({ style: 'personal' })).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('opens its record on "Entdecken"', () => {
    const record = toTry(input('2026-11-19', LAST), 44)!;
    expect(recordHash(record)).toBe(padHash(`platte ${record.id}`));
    expect(recordIdOf(`platte ${record.id}`)).toBe(record.id);
    expect(recordIdOf('sport:mtb')).toBeUndefined();
  });
});
