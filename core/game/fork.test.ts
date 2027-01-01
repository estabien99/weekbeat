import { describe, expect, it } from 'vitest';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { Journey, LoggedActivity, PathEnrollment, Profile } from '../model/types.ts';
import { PATHS } from '../paths/catalogue.ts';
import { forkRhythm } from './fork.ts';

const text = { de: 'x', en: 'x' };
const journey: Journey = {
  id: 'j',
  name: text,
  summary: text,
  area: 'strength',
  instrument: 'bass',
  ruleIds: [],
  finds: { unit: 'reps', exerciseId: 'extra', journeyId: 'k' },
  steps: [],
  fork: { rhythm: { pathId: 'strength-basics', stepId: 'two-weeks-two-days' }, branches: [] },
};
const profile = { id: 'p', name: 'P', householdId: 'h' } as Profile;
const strength = activityCatalogue.find((a) => a.category === 'strength')!.id;
const log = (day: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: `${day}${over.profileId ?? ''}`,
  profileId: 'p',
  activityTypeId: strength,
  start: `${day}T18:00`,
  durationMin: 30,
  source: 'manual',
  ...over,
});
const walk = (over: Partial<PathEnrollment> = {}): PathEnrollment => ({
  id: 'e',
  profileId: 'p',
  pathId: 'strength-basics',
  startedOn: '2026-11-02',
  ...over,
});
const rhythm = (enrollments: PathEnrollment[], logs: LoggedActivity[] = [], over: Partial<Profile> = {}) =>
  forkRhythm({
    journey,
    paths: PATHS,
    profile: { ...profile, ...over },
    enrollments,
    logs,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today: '2026-11-22',
  });
const twoWeeks = ['2026-11-02', '2026-11-04', '2026-11-16', '2026-11-18'].map((d) => log(d));

describe('forkRhythm', () => {
  it('is nothing for a journey without a fork or with an unknown path', () => {
    const base = {
      paths: PATHS,
      profile,
      enrollments: [],
      logs: [],
      catalogue: activityCatalogue,
      rules: knowledgeRules,
    };
    const noFork: Journey = { ...journey };
    delete noFork.fork;
    expect(forkRhythm({ ...base, journey: noFork, today: '2026-11-22' })).toBeUndefined();
    expect(forkRhythm({ ...base, paths: [], journey, today: '2026-11-22' })).toBeUndefined();
  });

  it('needs the path: training without it does not count', () => {
    expect(rhythm([], twoWeeks)).toMatchObject({ walking: false, weeksMet: 0, weeks: 2, met: false });
    expect(rhythm([walk({ profileId: 'q' })], twoWeeks)).toMatchObject({ walking: false, met: false });
  });

  it('counts weeks from the day the path was taken, not in a row, whatever step the person is on', () => {
    expect(rhythm([walk()], twoWeeks.slice(0, 3))).toMatchObject({ walking: true, weeksMet: 1, met: false });
    expect(rhythm([walk()], twoWeeks)).toMatchObject({ weeksMet: 2, met: true });
    expect(rhythm([walk({ startedOn: '2026-11-09' })], twoWeeks)).toMatchObject({ weeksMet: 1, met: false });
  });

  it('keeps weeks once kept, also after leaving the path', () => {
    const left = rhythm([walk({ endedOn: '2026-11-20' }), walk({ id: 'f', startedOn: '2026-11-21' })], twoWeeks);
    expect(left).toMatchObject({ walking: true, met: true });
  });

  it('keeps the weeks of the MTB path, which ends with the same step (#398)', () => {
    expect(rhythm([walk({ pathId: 'mtb-balance' })], twoWeeks)).toMatchObject({
      path: { id: 'mtb-balance' },
      walking: true,
      met: true,
    });
    expect(rhythm([walk({ pathId: 'stay-flexible' })], twoWeeks)).toMatchObject({ walking: false, met: false });
  });

  it("ignores other people's training", () => {
    expect(
      rhythm(
        [walk()],
        twoWeeks.map((l) => ({ ...l, profileId: 'q' })),
      ),
    ).toMatchObject({ weeksMet: 0 });
  });
});
