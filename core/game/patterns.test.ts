import { describe, expect, it } from 'vitest';
import type { PlannedSession, Profile } from '../model/types.ts';
import { patternsOf, slotKey } from './patterns.ts';

const profile: Profile = {
  id: 'p',
  householdId: 'h',
  name: 'Alex',
  lang: 'de',
  level: 'beginner',
  goals: [{ kind: 'sessions', target: 3 }],
  hobbies: ['yoga', 'mtb'],
  limitations: [],
  game: { enabled: true },
};
const weekStart = '2026-12-21';
const why = { de: '', en: '' };
const date = (week: number, day: number) => {
  const d = new Date('2026-12-21T12:00Z');
  d.setUTCDate(d.getUTCDate() - week * 7 + day);
  return d.toISOString().slice(0, 10);
};
/** The same session in each of the last `weeks` weeks, ticked off in the first `hits`. */
const every = (weeks: number, hits: number, day: number, time: string, over: Partial<PlannedSession> = {}) =>
  Array.from({ length: weeks }, (_, i): PlannedSession => ({
    id: `${day}-${time}-${i}-${over.activityTypeId ?? ''}`,
    profileId: 'p',
    activityTypeId: 'jogging',
    start: `${date(i + 1, day)}T${time}`,
    durationMin: 40,
    why,
    status: i < hits ? 'done' : 'missed',
    ...over,
  }));
const find = (planned: PlannedSession[], p: Partial<Profile> = {}) =>
  patternsOf({ profile: { ...profile, ...p }, weekStart, planned, logs: [] });
const ids = (planned: PlannedSession[], p: Partial<Profile> = {}) => find(planned, p).patterns.map((x) => x.id);

describe('patternsOf', () => {
  const tuesday = every(8, 8, 1, '18:00');
  const friday = every(8, 2, 4, '18:00');

  it('finds the time that works and the one that does not, with the numbers', () => {
    const { patterns, slots, sessions } = find([...tuesday, ...friday]);
    expect(patterns.map((p) => p.id)).toEqual(['slot-bad:4:evening', 'slot-good:1:evening']);
    expect(patterns[1]).toMatchObject({ tally: { hit: 8, of: 8 }, other: { hit: 2, of: 8 } });
    expect(slots.get(slotKey(4, 'evening'))).toEqual({ hit: 2, of: 8 });
    expect(sessions).toBe(16);
  });

  it('stays silent with too few sessions or no clear gap', () => {
    expect(ids([...every(5, 5, 1, '18:00'), ...friday])).toEqual([]);
    expect(ids([...tuesday, ...every(8, 6, 4, '18:00')])).toEqual([]);
  });

  it('counts a past session nobody ticked off as planned, and a linked log as done', () => {
    const open = friday.map((s): PlannedSession => ({ ...s, status: 'accepted' }));
    expect(find([...tuesday, ...open]).slots.get(slotKey(4, 'evening'))).toEqual({ hit: 0, of: 8 });
    const logs = open.map((s) => ({
      id: `l${s.id}`,
      profileId: 'p',
      activityTypeId: 'jogging',
      start: s.start,
      durationMin: 40,
      source: 'manual',
      plannedSessionId: s.id,
    }));
    expect(patternsOf({ profile, weekStart, planned: [...tuesday, ...open], logs }).patterns).toEqual([]);
  });

  it('leaves out moved and proposed sessions, other people, this week, older weeks and pauses', () => {
    const others = [
      ...friday.map((s): PlannedSession => ({ ...s, status: 'moved' })),
      ...friday.map((s): PlannedSession => ({ ...s, status: 'proposed' })),
      ...friday.map((s) => ({ ...s, profileId: 'q' })),
      ...every(1, 0, 4, '18:00', { start: '2026-12-22T18:00' }),
      ...every(1, 0, 4, '18:00', { start: '2026-09-25T18:00' }),
    ];
    expect(find([...tuesday, ...others]).sessions).toBe(8);
    expect(find(friday, { pauses: [{ from: '2026-01-01', to: '2026-12-20' }] }).sessions).toBe(0);
  });

  it('finds the length, the activity and the company, each only when it can be changed', () => {
    const short = every(7, 7, 0, '07:00', { durationMin: 25 });
    const long = every(7, 2, 2, '19:00', { durationMin: 90 });
    const own = (over: Partial<PlannedSession>, x: PlannedSession[]) => x.map((s) => ({ ...s, ...over }));
    expect(ids([...short, ...long])).toContain('length:30');
    expect(ids([...short, ...long]).filter((i) => i.startsWith('length'))).toHaveLength(1);
    expect(ids([...short, ...long], { preferredSessionMin: 30 })).not.toContain('length:30');
    expect(ids([...own({ programmeId: 'c' }, short), ...long])).not.toContain('length:30');

    const yoga = [...own({ activityTypeId: 'yoga' }, short), ...long];
    expect(ids(yoga)).toContain('activity:yoga');
    expect(ids(yoga, { activityMix: [{ activityTypeId: 'yoga', amount: 'less' }] })).not.toContain('activity:yoga');
    expect(ids(yoga, { hobbies: [] })).not.toContain('activity:yoga');

    const answers = {
      patternAnswers: ['length:30', 'slot-good:0:morning'].map((id) => ({ id, answer: 'no' as const })),
    };
    expect(ids([...own({ withProfileIds: ['q'] }, short), ...long], answers)).toContain('together');
    expect(ids([...short, ...long], answers)).not.toContain('length:30');
  });
});
