import { describe, expect, it } from 'vitest';
import { activityCatalogue as catalogue, knowledgeRules } from '../../knowledge/index.ts';
import type { LoggedActivity, Place, Profile } from '../model/types.ts';
import { newInstrument, remixTrack, songWeeks } from './remix.ts';
import { gameState } from './state.ts';
import { trackAlbums } from './track.ts';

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
const log = (start: string, activityTypeId: string): LoggedActivity => ({
  id: `${start}-${activityTypeId}`,
  profileId: 'p',
  activityTypeId,
  start,
  durationMin: 40,
  source: 'manual',
});
const logs = [
  log('2026-12-14T18:00', 'weight-training'),
  log('2026-12-16T18:00', 'weight-training'),
  log('2026-12-19T10:00', 'mtb'),
  log('2026-12-08T18:00', 'yoga'),
];
const albums = trackAlbums({ profileId: 'p', weekStart: '2026-12-21', logs, planned: [], sets: [], catalogue });
const place = (id: string, categories: string[], membershipIds: string[] = []): Place => ({
  id,
  name: id,
  kind: 'own',
  categories,
  membershipIds,
  equipment: [],
});
const swimming = catalogue.find((a) => a.id === 'swimming-laps')!;
const track = (direction: Parameters<typeof remixTrack>[0]['direction']) =>
  remixTrack({ profile, albums, direction, activity: swimming, catalogue })!;
const activities = (t: ReturnType<typeof track>) => t.notes.map((n) => n.activityTypeId);

describe('remixTrack', () => {
  it('starts from the recent song closest to the goal', () => {
    expect(songWeeks(albums)).toBe(2);
    expect(activities(track('keep'))).toEqual(['weight-training', 'weight-training', 'mtb']);
    expect(remixTrack({ profile, albums: [], direction: 'keep', catalogue })).toBeUndefined();
  });
  it('swaps one session for the new activity, and adds one only when louder', () => {
    expect(activities(track('new')).sort()).toEqual(['mtb', 'swimming-laps', 'weight-training']);
    expect(track('louder').notes).toHaveLength(4);
    expect(new Set(track('louder').notes.map((n) => n.day)).size).toBe(4);
  });
  it('keeps the calmest half when quieter', () => {
    expect(track('quieter').notes).toHaveLength(2);
    expect(activities(track('quieter'))).toEqual(['weight-training', 'weight-training']);
  });
});

describe('newInstrument', () => {
  const find = (places: Place[]) =>
    newInstrument({
      profile,
      logs,
      places,
      memberships: [{ id: 'm', ownerProfileId: 'p' } as never],
      catalogue,
      today: '2026-12-25',
    });
  it('offers something new they could do, with a missing instrument first', () => {
    const found = find([place('pool', ['swimming'], ['m']), place('hall', ['climbing'])]);
    expect(found).toMatchObject({ place: { id: 'pool' }, activity: { category: 'swimming' } });
  });
  it('never offers what they know or have nowhere to do', () => {
    const found = find([]);
    expect(found?.place).toBeUndefined();
    expect(['yoga', 'mtb', 'weight-training']).not.toContain(found?.activity.id);
    expect(found?.activity.setting).not.toBe('indoor');
  });
});

describe('a quieter week in the game', () => {
  const state = (p: Partial<Profile>) =>
    gameState({
      profile: { ...profile, ...p },
      logs,
      planned: [],
      catalogue,
      rules: knowledgeRules,
      today: '2026-12-21',
    })!;
  const at = (p: Partial<Profile>, weekStart: string) => state(p).weeks.find((w) => w.weekStart === weekStart)!;
  it('is met with the smaller goal, and other weeks keep theirs', () => {
    const two = logs.filter((l) => l.activityTypeId !== 'mtb');
    const remixes = [{ on: '2026-12-10', direction: 'quieter' as const }];
    const week = (r: Partial<Profile>, w: string) =>
      gameState({
        profile: { ...profile, ...r },
        logs: two,
        planned: [],
        catalogue,
        rules: knowledgeRules,
        today: '2026-12-21',
      })!.weeks.find((x) => x.weekStart === w)!;
    expect(week({}, '2026-12-14').status).toBe('missed');
    expect(week({ remixes }, '2026-12-14')).toMatchObject({ status: 'met', goals: [{ goal: { target: 2 } }] });
    expect(week({ remixes }, '2026-12-07').goals[0]!.goal.target).toBe(3);
  });
  it('louder asks for nothing more and gives nothing more', () => {
    const remixes = [{ on: '2026-12-10', direction: 'louder' as const }];
    expect(at({ remixes }, '2026-12-14')).toEqual(at({}, '2026-12-14'));
  });
});
