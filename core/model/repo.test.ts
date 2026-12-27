import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateRows } from './validate.ts';
import { WeekbeatDB, exportAll, importAll, parseExportFile } from './db.ts';
import {
  ValidationError,
  addHobby,
  addProfile,
  createHousehold,
  getAvailability,
  getHousehold,
  normalizeWindows,
  saveActivityMix,
  savePreferences,
  setFixedDates,
  setGameEnabled,
  setGameMode,
  setGear,
  setWindows,
  setGenre,
  updateProfile,
  type NewProfile,
} from './repo.ts';

const anna: NewProfile = { name: ' Anna ', lang: 'de', level: 'intermediate', goal: { kind: 'sessions', target: 3 } };
const ben: NewProfile = { name: 'Ben', lang: 'en', level: 'beginner', goal: { kind: 'minutes', target: 150 } };

let db: WeekbeatDB;
beforeEach(() => {
  db = new WeekbeatDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const TODAY = '2026-11-25'; // Wednesday

describe('household and profiles', () => {
  it('creates a household with its first profile and empty availability', async () => {
    const { household, profile } = await createHousehold(db, 'Unser Nest', anna);
    expect(profile.name).toBe('Anna');
    expect(household.memberIds).toEqual([profile.id]);
    expect((await getHousehold(db))?.name).toBe('Unser Nest');
    expect((await getAvailability(db, profile.id))?.windows).toEqual([]);
  });

  it('allows only one household', async () => {
    await createHousehold(db, 'A', anna);
    await expect(createHousehold(db, 'B', ben)).rejects.toThrow(ValidationError);
  });

  it('adds further profiles to the household', async () => {
    await createHousehold(db, 'Wir', anna);
    const p = await addProfile(db, ben);
    expect((await getHousehold(db))?.memberIds).toContain(p.id);
    expect(await db.profiles.count()).toBe(2);
  });

  it('needs a household before adding profiles', async () => {
    await expect(addProfile(db, ben)).rejects.toThrow(/household/i);
  });

  it('validates names and goals', async () => {
    await expect(createHousehold(db, ' ', anna)).rejects.toThrow(ValidationError);
    await expect(createHousehold(db, 'Wir', { ...anna, name: '' })).rejects.toThrow(/Name/);
    await expect(createHousehold(db, 'Wir', { ...anna, goal: { kind: 'sessions', target: 0 } })).rejects.toThrow(
      /goal/,
    );
  });

  it('updates a profile and keeps extra goals', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await db.profiles.update(profile.id, {
      goals: [anna.goal, { kind: 'minutes', target: 60, categories: ['strength'] }],
    });
    await updateProfile(db, profile.id, { ...anna, name: 'Anna M.', goal: { kind: 'sessions', target: 4 } }, TODAY);
    const p = await db.profiles.get(profile.id);
    expect(p?.name).toBe('Anna M.');
    expect(p?.goals).toHaveLength(2);
    expect(p?.goals[0]?.target).toBe(4);
    await expect(updateProfile(db, 'nope', anna, TODAY)).rejects.toThrow(/Unknown/);
  });

  it('stores, validates and clears the usual session length', async () => {
    const { profile } = await createHousehold(db, 'Wir', { ...anna, sessionMin: 45 });
    expect((await db.profiles.get(profile.id))?.preferredSessionMin).toBe(45);
    for (const sessionMin of [0, -10, 12.5, Number.NaN])
      await expect(updateProfile(db, profile.id, { ...anna, sessionMin }, TODAY)).rejects.toThrow(/Session length/);
    await updateProfile(db, profile.id, { ...anna, sessionMin: 30 }, TODAY);
    expect((await db.profiles.get(profile.id))?.preferredSessionMin).toBe(30);
    await updateProfile(db, profile.id, anna, TODAY);
    const cleared = await db.profiles.get(profile.id);
    expect(cleared && 'preferredSessionMin' in cleared).toBe(false);
    expect((await addProfile(db, ben)).preferredSessionMin).toBeUndefined();
  });
});

describe('fixed dates (#230)', () => {
  const training = { id: 'f1', activityTypeId: 'handball', day: 2 as const, time: '19:00', durationMin: 90 };

  it('are replaced as a whole, survive export and import, and an empty list clears them', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await setFixedDates(db, profile.id, [{ ...training, id: 'old' }]);
    await setFixedDates(db, profile.id, [training]);
    const file = parseExportFile(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    expect((await db.profiles.get(profile.id))?.fixedDates).toEqual([training]);
    await setFixedDates(db, profile.id, []);
    const p = await db.profiles.get(profile.id);
    expect(p && 'fixedDates' in p).toBe(false);
  });

  it('are checked when saved and when imported', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    const save = (over: object) => setFixedDates(db, profile.id, [{ ...training, ...over }]);
    await expect(save({ activityTypeId: '' })).rejects.toThrow(/activity/);
    await expect(save({ time: '7 Uhr' })).rejects.toThrow(/HH:mm/);
    await expect(save({ durationMin: 0 })).rejects.toThrow(/length/);
    await expect(setFixedDates(db, 'nope', [training])).rejects.toThrow(/Unknown/);
    expect(validateRows('profiles', [{ ...profile, fixedDates: [training] }])).toBeNull();
    expect(validateRows('profiles', [{ ...profile, fixedDates: [{ ...training, day: 8 }] }])).toMatch(/day/);
  });
});

describe('preferences (interview)', () => {
  it('stores hobbies, length and automatic planning, and can clear the length', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await savePreferences(db, profile.id, { hobbies: ['yoga', 'mtb', 'yoga'], sessionMin: 45, autoPlan: true });
    let p = await db.profiles.get(profile.id);
    expect(p).toMatchObject({ hobbies: ['mtb', 'yoga'], preferredSessionMin: 45, autoPlan: true });
    await savePreferences(db, profile.id, { hobbies: [], autoPlan: false });
    p = await db.profiles.get(profile.id);
    expect(p).toMatchObject({ hobbies: [], autoPlan: false });
    expect(p && 'preferredSessionMin' in p).toBe(false);
  });

  it('validates the answers', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await expect(savePreferences(db, profile.id, { hobbies: [], sessionMin: 0, autoPlan: false })).rejects.toThrow(
      /Session length/,
    );
    await expect(savePreferences(db, profile.id, { hobbies: [' '], autoPlan: false })).rejects.toThrow(/Hobbies/);
    await expect(savePreferences(db, 'nope', { hobbies: [], autoPlan: false })).rejects.toThrow(/Unknown/);
  });
});

describe('activity mix', () => {
  it('stores and clears the mix, and drops amounts of what is no longer liked', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await savePreferences(db, profile.id, { hobbies: ['mtb', 'yoga'], autoPlan: false });
    const activityMix = [
      { activityTypeId: 'mtb', amount: 'less' as const },
      { activityTypeId: 'yoga', amount: 'off' as const },
    ];
    await saveActivityMix(db, profile.id, { activityMix, ridesInDark: true });
    expect(await db.profiles.get(profile.id)).toMatchObject({ activityMix, ridesInDark: true });
    await savePreferences(db, profile.id, { hobbies: ['mtb'], autoPlan: false });
    expect((await db.profiles.get(profile.id))?.activityMix).toEqual([activityMix[0]]);
    await saveActivityMix(db, profile.id, { activityMix: [], ridesInDark: false });
    const cleared = await db.profiles.get(profile.id);
    expect(cleared).not.toHaveProperty('activityMix');
    expect(cleared).not.toHaveProperty('ridesInDark');
    await expect(saveActivityMix(db, 'nobody', { activityMix: [], ridesInDark: false })).rejects.toThrow();
  });

  it('adds a hobby once', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await addHobby(db, profile.id, 'bouldering');
    await addHobby(db, profile.id, 'bouldering');
    expect((await db.profiles.get(profile.id))?.hobbies).toEqual(['bouldering']);
    await expect(addHobby(db, 'nobody', 'yoga')).rejects.toThrow();
  });
});

describe('game switches', () => {
  it("sets the household mode and a person's own switch, keeping the game maximum", async () => {
    await expect(setGameMode(db, 'off')).rejects.toThrow(ValidationError);
    const { profile } = await createHousehold(db, 'Wir', anna);
    await setGameMode(db, 'cooperative');
    expect((await getHousehold(db))?.gameMode).toBe('cooperative');
    await db.profiles.update(profile.id, { game: { enabled: true, weeklyMaxSessions: 4 } });
    await setGameEnabled(db, profile.id, false);
    expect((await db.profiles.get(profile.id))?.game).toEqual({ enabled: false, weeklyMaxSessions: 4 });
    await expect(setGameEnabled(db, 'nope', true)).rejects.toThrow(/Unknown/);
  });
});

describe('gear at home (#201)', () => {
  it('keeps what the household has in a fixed order, and nothing when it has none', async () => {
    await expect(setGear(db, ['band'])).rejects.toThrow(ValidationError);
    await createHousehold(db, 'Wir', anna);
    await setGear(db, ['kettlebell', 'band']);
    expect((await getHousehold(db))?.gear).toEqual(['band', 'kettlebell']);
    await expect(setGear(db, ['bench'])).rejects.toThrow(/Unknown gear/);
    await setGear(db, []);
    expect(await getHousehold(db)).not.toHaveProperty('gear');
  });
});

describe('availability', () => {
  it('normalizes: sorts and merges overlapping windows per day', () => {
    expect(
      normalizeWindows([
        { day: 3, from: '18:00', to: '20:00' },
        { day: 1, from: '19:00', to: '21:00' },
        { day: 1, from: '18:00', to: '19:30' },
        { day: 1, from: '06:00', to: '07:00' },
      ]),
    ).toEqual([
      { day: 1, from: '06:00', to: '07:00' },
      { day: 1, from: '18:00', to: '21:00' },
      { day: 3, from: '18:00', to: '20:00' },
    ]);
  });

  it('keeps work breaks apart and cuts them out of other free time', () => {
    expect(
      normalizeWindows([
        { day: 1, from: '11:00', to: '15:00' },
        { day: 1, from: '12:00', to: '12:30', workBreak: true },
        { day: 1, from: '12:30', to: '13:00', workBreak: true },
        { day: 2, from: '12:00', to: '13:00' },
      ]),
    ).toEqual([
      { day: 1, from: '11:00', to: '12:00' },
      { day: 1, from: '12:00', to: '13:00', workBreak: true },
      { day: 1, from: '13:00', to: '15:00' },
      { day: 2, from: '12:00', to: '13:00' },
    ]);
  });

  it('rejects invalid windows', () => {
    expect(() => normalizeWindows([{ day: 1, from: '20:00', to: '18:00' }])).toThrow(ValidationError);
    expect(() => normalizeWindows([{ day: 8 as never, from: '18:00', to: '19:00' }])).toThrow(/Day/);
    expect(() => normalizeWindows([{ day: 1, from: '25:00', to: '26:00' }])).toThrow(/HH:mm/);
  });

  it('stores windows per profile', async () => {
    const { profile } = await createHousehold(db, 'Wir', anna);
    await setWindows(db, profile.id, [{ day: 6, from: '09:00', to: '12:00' }]);
    expect((await getAvailability(db, profile.id))?.windows).toEqual([{ day: 6, from: '09:00', to: '12:00' }]);
    await setWindows(db, 'orphan', [{ day: 1, from: '09:00', to: '10:00' }]);
    expect((await getAvailability(db, 'orphan'))?.windows).toHaveLength(1);
  });
});

describe('setGenre', () => {
  it('keeps the genre, also when the profile is edited, and refuses unknown ones', async () => {
    const { profile } = await createHousehold(db, 'Home', anna);
    await setGenre(db, profile.id, 'hiphop');
    await updateProfile(db, profile.id, { ...anna, name: 'Anna M.' }, TODAY);
    expect((await db.profiles.get(profile.id))!.genre).toBe('hiphop');
    await expect(setGenre(db, profile.id, 'polka' as 'funk')).rejects.toThrow(/genre/);
    await expect(setGenre(db, 'nope', 'funk')).rejects.toThrow(/Unknown/);
    expect(validateRows('profiles', [{ ...profile, genre: 'funk' }])).toBeNull();
    expect(validateRows('profiles', [{ ...profile, genre: 'polka' }])).toMatch(/genre/);
  });
});
