import { describe, expect, it } from 'vitest';
import type { LoggedActivity, PathEnrollment, Profile } from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { pathFocusFor } from './pathFocus.ts';

const person: Profile = {
  id: 'p-a',
  householdId: 'h',
  name: 'A',
  lang: 'de',
  level: 'beginner',
  goals: [{ kind: 'sessions', target: 3 }],
  hobbies: [],
  limitations: [],
  game: { enabled: true },
};
const enrolled = (over: Partial<PathEnrollment> = {}): PathEnrollment => ({
  id: 'e1',
  profileId: 'p-a',
  pathId: 'strength-basics',
  startedOn: '2026-11-23',
  ...over,
});
const focus = (enrollments: PathEnrollment[], logs: Parameters<typeof pathFocusFor>[0]['logs'] = []) =>
  pathFocusFor({
    profiles: [person],
    enrollments,
    logs,
    planned: [],
    blocks: [],
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today: '2026-11-25',
  });

describe('pathFocusFor', () => {
  it('turns the current days step into the planner focus', () => {
    expect(focus([enrolled()])).toEqual([
      {
        profileId: 'p-a',
        pathName: { de: 'Kraft-Grundlagen', en: 'Strength basics' },
        step: 1,
        steps: 4,
        categories: ['strength'],
        days: 1,
      },
    ]);
  });

  it('asks for a strength day on a block step too, which two such weeks meet as well (#398)', () => {
    const log: LoggedActivity = {
      id: 'l1',
      profileId: 'p-a',
      activityTypeId: 'bodyweight-moderate',
      start: '2026-11-23T18:00',
      durationMin: 30,
      source: 'manual',
    };
    expect(focus([enrolled()], [log])).toMatchObject([{ step: 2, categories: ['strength'], days: 1 }]);
  });

  it('adds nothing without an active enrollment', () => {
    expect(focus([])).toEqual([]);
    expect(focus([enrolled({ endedOn: '2026-11-24' })])).toEqual([]);
    expect(focus([enrolled({ pathId: 'no-such-path' })])).toEqual([]);
  });
});
