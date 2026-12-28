import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  WeekbeatDB,
  createHousehold,
  exportAll,
  importAll,
  parseExportFile,
  setOtherWeek,
  type PlannedSession,
  type Profile,
} from '../core/index.ts';
import { changeOf, draftOf, misfits, stillToCome } from './otherWeek.ts';

const MON = '2026-11-23'; // date -d 2026-11-23 +%A → Monday
const usual = [
  { day: 1 as const, from: '12:00', to: '13:00', workBreak: true as const },
  { day: 2 as const, from: '18:15', to: '21:30' },
  { day: 6 as const, from: '09:00', to: '14:00' },
];
const person = (over: Partial<Profile> = {}): Profile => ({
  id: 'p',
  householdId: 'h',
  name: 'A',
  lang: 'de',
  level: 'beginner',
  goals: [{ kind: 'sessions', target: 3 }],
  hobbies: [],
  limitations: [],
  game: { enabled: true },
  ...over,
});
const session = (over: Partial<PlannedSession>): PlannedSession => ({
  id: 's',
  profileId: 'p',
  activityTypeId: 'yoga',
  start: '2026-11-24T19:00',
  durationMin: 45,
  why: { de: '', en: '' },
  status: 'accepted',
  ...over,
});

describe('the form of a different week (#230)', () => {
  it('starts with the usual week and saves nothing when nothing changes', () => {
    const draft = draftOf(person(), usual, MON);
    expect(draft).toEqual({
      slots: ['1-noon', '2-evening', '6-morning', '6-noon'],
      away: [],
      lighter: false,
    });
    expect(changeOf(draft, person(), usual, MON, 1)).toEqual({ days: [] });
  });

  it('saves only the days that differ, with the person’s own hours where the day has them', () => {
    const draft = draftOf(person(), usual, MON);
    const change = changeOf(
      { ...draft, slots: ['1-noon', '1-evening', '6-morning', '6-noon'], away: [1], lighter: true },
      person(),
      usual,
      MON,
      1,
    );
    expect(change).toEqual({
      lighter: true,
      days: [
        {
          day: 1,
          away: true,
          windows: [
            { day: 1, from: '12:00', to: '13:00', workBreak: true },
            { day: 1, from: '17:30', to: '21:00' },
          ],
        },
        { day: 2, windows: [] },
      ],
    });
    const saved = person({ otherWeeks: [{ week: MON, ...change }] });
    expect(draftOf(saved, usual, MON)).toMatchObject({ away: [1], lighter: true });
    // From Tuesday on, what was said about Monday stays.
    expect(changeOf({ ...draftOf(saved, usual, MON), away: [] }, saved, usual, MON, 2)).toEqual(change);
  });

  it('shows a fixed date as time, and a late one keeps its start', () => {
    const p = person({ fixedDates: [{ id: 'f', activityTypeId: 'handball', day: 3, time: '21:30', durationMin: 60 }] });
    const draft = draftOf(p, usual, MON);
    expect(draft.slots).toContain('3-evening');
    const { days } = changeOf({ ...draft, slots: [...draft.slots, '3-morning'] }, p, usual, MON, 1);
    expect(days[0]!.windows.some((w) => w.from <= '21:30' && '21:30' < w.to)).toBe(true);
  });

  it('knows what no longer fits', () => {
    const days = [
      { day: 2 as const, windows: [{ day: 2 as const, from: '06:00', to: '09:00' }] },
      { day: 3 as const, away: true as const, windows: [{ day: 3 as const, from: '17:30', to: '21:00' }] },
    ];
    expect(misfits(session({}), days)).toBe(true);
    expect(misfits(session({ start: '2026-11-24T07:00' }), days)).toBe(false);
    expect(misfits(session({ start: '2026-11-25T18:00' }), days)).toBe(false);
    expect(misfits(session({ start: '2026-11-25T18:00', placeId: 'studio' }), days)).toBe(true);
    expect(misfits(session({ start: '2026-11-25T18:00', activityTypeId: 'mtb' }), days)).toBe(true);
    expect(misfits(session({ start: '2026-11-26T18:00', activityTypeId: 'mtb' }), days)).toBe(false);
    const list = [session({ status: 'done' }), session({ id: 'b' }), session({ id: 'c', start: '2026-11-23T07:00' })];
    expect(stillToCome(list, '2026-11-23T12:00').map((s) => s.id)).toEqual(['b']);
  });

  it('is saved per week, survives export and import, and goes away again', async () => {
    const db = new WeekbeatDB('other-week');
    const { profile } = await createHousehold(db, 'Wir', {
      name: 'A',
      lang: 'de',
      level: 'beginner',
      goal: { kind: 'sessions', target: 3 },
    });
    const get = async () => (await db.profiles.get(profile.id))!.otherWeeks;
    await setOtherWeek(db, profile.id, '2026-11-30', { days: [], lighter: true });
    await setOtherWeek(db, profile.id, MON, { days: [{ day: 2, windows: [] }] });
    await importAll(db, parseExportFile(JSON.stringify(await exportAll(db))));
    expect(await get()).toEqual([
      { week: MON, days: [{ day: 2, windows: [] }] },
      { week: '2026-11-30', days: [], lighter: true },
    ]);
    await expect(
      setOtherWeek(db, profile.id, MON, { days: [{ day: 2, windows: [{ day: 3, from: '06:00', to: '07:00' }] }] }),
    ).rejects.toThrow(/day/);
    await expect(setOtherWeek(db, 'nope', MON, undefined)).rejects.toThrow(/Unknown/);
    await setOtherWeek(db, profile.id, MON, { days: [] });
    await setOtherWeek(db, profile.id, '2026-11-30', undefined);
    expect(await get()).toBeUndefined();
    await db.delete();
  });
});
