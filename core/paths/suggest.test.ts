import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity } from '../model/types.ts';
import { profile } from '../planner/fixtures.ts';
import { PATHS } from './catalogue.ts';
import { suggestPaths, type SuggestInput } from './suggest.ts';

// Today is Tuesday 2026-12-01; the four complete weeks before it start on 11-02, 11-09, 11-16 and 11-23 (Mondays).
const TODAY = '2026-12-01';
const log = (start: string, activityTypeId: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `${start}-${activityTypeId}`,
  profileId: 'p-a',
  activityTypeId,
  start,
  durationMin: 40,
  source: 'manual',
  ...over,
});
const run = (logs: LoggedActivity[], over: Partial<SuggestInput> = {}) =>
  suggestPaths({
    profile: profile(),
    paths: PATHS,
    logs,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today: TODAY,
    walkedPathIds: [],
    ...over,
  });
const ids = (s: ReturnType<typeof run>) => s.map((x) => x.pathId);

/** Two strength days and 160 minutes of brisk walking in each of the four complete weeks: no gap. */
const metTargets = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].flatMap((monday) =>
  [0, 1].flatMap((d) => {
    const day = (n: number) => `2026-11-${String(Number(monday.slice(8)) + n).padStart(2, '0')}`;
    return [
      log(`${day(d)}T07:00:00`, 'bodyweight-moderate'),
      log(`${day(d + 2)}T07:00:00`, 'brisk-walking'),
      log(`${day(d + 4)}T07:00:00`, 'brisk-walking'),
    ];
  }),
);

describe('path suggestions', () => {
  it('suggests the MTB path for someone who rides and has no strength, with the rule as the reason', () => {
    const s = run([
      ...metTargets.filter((l) => l.activityTypeId !== 'bodyweight-moderate'),
      log('2026-11-28T10:00:00', 'mtb'),
    ]);
    expect(s[0]).toEqual({
      pathId: 'mtb-balance',
      reason: { kind: 'complement', ruleId: 'complement-mtb-overuse', activityIds: ['mtb'] },
    });
  });

  it('drops the complement once a strength session is in the window', () => {
    const s = run([...metTargets, log('2026-11-28T10:00:00', 'mtb')]);
    expect(ids(s)).toEqual([]);
  });

  it('ignores riding older than the window', () => {
    const s = run(
      [...metTargets, log('2026-10-20T10:00:00', 'mtb')].filter((l) => l.activityTypeId !== 'bodyweight-moderate'),
    );
    expect(s.some((x) => x.reason.kind === 'complement')).toBe(false);
  });

  it('suggests strength and endurance paths for a gap, with the numbers', () => {
    const s = run([log('2026-11-24T07:00:00', 'bodyweight-moderate')]);
    expect(s.find((x) => x.pathId === 'strength-basics')?.reason).toEqual({
      kind: 'gap',
      need: 'strength',
      ruleId: 'who-weekly-targets-adults',
      average: 0.3,
      target: 2,
    });
    expect(s.find((x) => x.pathId === 'active-150')?.reason).toMatchObject({
      need: 'aerobic',
      average: 10,
      target: 150,
    });
    // Micro sessions count toward the minutes, so a micro path that cites the bout rule fits the aerobic gap.
    expect(
      PATHS.find(
        (p) =>
          p.id ===
          s.find((x) => x.pathId !== 'active-150' && x.reason.kind === 'gap' && x.reason.need === 'aerobic')?.pathId,
      )?.kind,
    ).toBe('micro');
  });

  it('suggests nothing when the WHO targets are met', () => {
    expect(run(metTargets)).toEqual([]);
  });

  it('counts micro sessions toward the aerobic average but not as strength days', () => {
    const micro = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].flatMap((monday) =>
      [0, 1, 2, 3, 4, 5, 6].map((n) => {
        const d = new Date(`${monday}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + n);
        return log(`${d.toISOString().slice(0, 10)}T12:00:00`, 'brisk-walking', { durationMin: 25, micro: true });
      }),
    );
    const s = run([...micro, ...metTargets.filter((l) => l.activityTypeId === 'bodyweight-moderate')]);
    expect(s).toEqual([]);
    const stairs = run(micro.map((l) => ({ ...l, activityTypeId: 'bodyweight-moderate' })));
    expect(stairs.some((x) => x.reason.kind === 'gap' && x.reason.need === 'strength')).toBe(true);
  });

  it('skips walked paths, caps the list and rests while paused', () => {
    expect(ids(run([], { walkedPathIds: ['strength-basics'] }))).not.toContain('strength-basics');
    expect(run([]).filter((x) => PATHS.find((p) => p.id === x.pathId)?.kind !== 'micro').length).toBeLessThanOrEqual(3);
    expect(run([]).filter((x) => PATHS.find((p) => p.id === x.pathId)?.kind === 'micro')).toHaveLength(1);
    expect(run([], { profile: profile({ pausedUntil: '2026-12-10' }) })).toEqual([]);
  });

  it('ignores other people’s logs', () => {
    expect(ids(run(metTargets.map((l) => ({ ...l, profileId: 'someone-else' }))))).toContain('strength-basics');
  });
});
