import { describe, expect, it } from 'vitest';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { MUSCLE_GROUPS, type LoggedActivity, type PlannedSession } from '../model/types.ts';
import { BODY_AREAS, weekCoverage } from './coverage.ts';
import { MON } from './fixtures.ts';

const log = (over: Partial<LoggedActivity>): LoggedActivity => ({
  id: crypto.randomUUID(),
  profileId: 'p1',
  activityTypeId: 'jogging',
  start: `${MON}T18:00`,
  durationMin: 30,
  source: 'manual',
  ...over,
});
const base = { sessions: [], catalogue: activityCatalogue, exercises: exerciseLibrary };

describe('weekCoverage', () => {
  it('puts every muscle group in exactly one body area', () => {
    const all = BODY_AREAS.flatMap((a) => [...a.groups]);
    expect([...all].sort()).toEqual([...MUSCLE_GROUPS].sort());
  });

  it('shows nothing trained in an empty week', () => {
    const c = weekCoverage({ ...base, logs: [] }, 'p1', MON);
    expect(c.covered).toEqual([]);
    expect(c.open).toEqual(BODY_AREAS.map((a) => a.id));
  });

  it("counts days per group from the activity's sourced groups", () => {
    const logs = [
      log({ start: `${MON}T07:00` }),
      log({ start: `${MON}T18:00`, activityTypeId: 'mtb' }),
      log({ start: '2026-11-25T18:00' }),
    ];
    const c = weekCoverage({ ...base, logs }, 'p1', MON);
    expect(c.days.quads).toBe(2); // two days, not three logs
    expect(c.days.hamstrings).toBe(1); // only MTB on Monday
    expect(c.covered).toEqual(['legs']);
    expect(c.open).toEqual(['core', 'back', 'chest', 'shoulders', 'arms']);
  });

  it('uses the exercises of a logged built-in workout', () => {
    const plank = exerciseLibrary.find((e) => e.primary.includes('abs'))!;
    const push = exerciseLibrary.find((e) => e.primary.includes('chest'))!;
    const session: PlannedSession = {
      id: 's1',
      profileId: 'p1',
      activityTypeId: 'bodyweight-moderate',
      start: `${MON}T18:00`,
      durationMin: 25,
      why: { de: '', en: '' },
      status: 'done',
      workout: { templateId: 'core-round', exerciseIds: [plank.id, push.id] },
    };
    const logs = [log({ activityTypeId: 'bodyweight-moderate', plannedSessionId: 's1' })];
    const c = weekCoverage({ ...base, sessions: [session], logs }, 'p1', MON);
    expect(c.covered).toContain('core');
    expect(c.covered).toContain('chest');
    expect(c.days.abs).toBe(1);
  });

  it('ignores other people, other weeks and logs merged into another', () => {
    const logs = [
      log({ profileId: 'p2' }),
      log({ start: '2026-11-22T18:00' }), // the Sunday before
      log({ start: '2026-11-30T08:00' }), // the next Monday
      log({ mergedIntoId: 'x' }),
    ];
    expect(weekCoverage({ ...base, logs }, 'p1', MON).covered).toEqual([]);
  });
});
