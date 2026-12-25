import { describe, expect, it } from 'vitest';
import type { Profile } from '../model/types.ts';
import { input, profile } from './fixtures.ts';
import { planWeek } from './plan.ts';

const plan = (over: Partial<Profile>) =>
  planWeek(
    input({ profiles: [profile(over)], programmes: [], anchors: [], memberships: [], places: [] }),
  ).proposals.map((p) => p.session);
const days = (over: Partial<Profile>) => plan(over).map((s) => new Date(`${s.start.slice(0, 10)}T12:00`).getDay());

describe('what the person said about their patterns (#138)', () => {
  const one: Partial<Profile> = { hobbies: ['jogging'], goals: [{ kind: 'sessions', target: 1 }] };
  it('prefers a time that suits them and says so', () => {
    const over = { ...one, patternAnswers: [{ id: 'slot-good:3:evening', answer: 'use' as const }] };
    expect(days(one)).not.toEqual([4]);
    expect(days(over)).toEqual([4]);
    expect(plan(over)[0]!.why.de).toContain('klappt bei dir meistens');
  });
  it('avoids a time that does not, but still uses it when nothing else is free', () => {
    const usual = days(one)[0]!;
    const id = `slot-bad:${(usual + 6) % 7}:${plan(one)[0]!.start.slice(11) < '11' ? 'morning' : 'evening'}`;
    expect(days({ ...one, patternAnswers: [{ id, answer: 'use' }] })).not.toEqual([usual]);
    const all = [0, 1, 2, 3, 4, 5, 6].flatMap((d) =>
      ['morning', 'evening'].map((p) => ({ id: `slot-bad:${d}:${p}`, answer: 'use' as const })),
    );
    expect(plan({ ...one, patternAnswers: all })).toHaveLength(1);
  });
  it('ignores a pattern the person called untrue', () => {
    const no = [{ id: 'slot-good:3:evening', answer: 'no' as const }];
    expect(plan({ ...one, patternAnswers: no })).toEqual(plan(one));
  });
});

describe('the chosen direction (#138)', () => {
  const three: Partial<Profile> = { hobbies: ['jogging', 'mtb'], goals: [{ kind: 'sessions', target: 3 }] };
  const remix = (direction: 'new' | 'quieter' | 'louder', activityTypeId?: string) =>
    plan({ ...three, remixes: [{ on: '2026-11-20', direction, activityTypeId }] });
  it('plans one more when louder and fewer when quieter', () => {
    expect(plan(three)).toHaveLength(3);
    expect(remix('louder')).toHaveLength(4);
    expect(remix('quieter')).toHaveLength(2);
  });
  it('gives the new activity a place without adding sessions', () => {
    const sessions = remix('new', 'hiking');
    expect(sessions).toHaveLength(3);
    expect(sessions.some((s) => s.activityTypeId === 'hiking')).toBe(true);
  });
});
