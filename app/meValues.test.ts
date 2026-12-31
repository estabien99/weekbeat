import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import de from './i18n/de.json';
import { connectedText, goalText, listText, sessionsText, sportsText, timesText } from './meValues.ts';

let t: TFunction;
beforeAll(async () => {
  t = await i18next.createInstance().init({ lng: 'de', resources: { de: { translation: de } } });
});

describe('what stands behind the rows of the settings', () => {
  it('shows a few names and counts the rest, but never "1 more"', () => {
    expect(listText(t, 'de', ['A', 'B'])).toBe('A und B');
    expect(listText(t, 'de', ['A', 'B', 'C', 'D'])).toBe('A, B, C und D');
    expect(listText(t, 'de', ['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C und 2 weitere');
  });

  it('names what the person wants more of first and leaves out what rests', () => {
    const hobbies = ['jogging', 'mtb', 'yoga'];
    const activityMix = [
      { activityTypeId: 'yoga', amount: 'more' as const },
      { activityTypeId: 'mtb', amount: 'off' as const },
    ];
    expect(sportsText(t, 'de', { hobbies, activityMix })).toBe('Yoga · Joggen');
    // Variations of one sport are one name.
    expect(sportsText(t, 'de', { hobbies: ['bodyweight-moderate', 'bodyweight-circuit'] })).toBe(
      'Körpergewichtstraining',
    );
    expect(sportsText(t, 'de', { hobbies: [] })).toBe('Noch nichts ausgewählt');
  });

  it('names each day once, in the order of the week', () => {
    expect(timesText(t, 'de', [{ day: 6 }, { day: 3 }, { day: 3 }], 1)).toBe('Mi, Sa · 1 fester Termin');
    expect(timesText(t, 'de', [], 0)).toBe('Noch keine Zeiten');
    expect(
      timesText(
        t,
        'de',
        ([1, 2, 3, 4, 5, 6, 7] as const).map((day) => ({ day })),
        2,
      ),
    ).toBe('Jeden Tag · 2 feste Termine');
  });

  it('says the weekly goal, or how many there are', () => {
    expect(goalText(t, { goals: [{ kind: 'sessions', target: 3 }] })).toBe('3 Einheiten pro Woche');
    expect(
      goalText(t, {
        goals: [
          { kind: 'sessions', target: 1, activityTypeIds: ['mtb'] },
          { kind: 'sessions', target: 2, categories: ['strength'] },
        ],
      }),
    ).toBe('2 Wochenziele');
  });

  it('says experience, length and who starts the week', () => {
    expect(sessionsText(t, { level: 'beginner' })).toBe('Einsteiger:in · Länge automatisch');
    expect(sessionsText(t, { level: 'advanced', preferredSessionMin: 45 })).toMatch(/^Erfahren · 45\sMin/u);
    expect(sessionsText(t, { level: 'beginner', autoPlan: true })).toMatch(/ · Wochenvorschlag automatisch$/u);
  });

  it('names what is connected for this person, not a sign-in that ended or somebody else’s', () => {
    expect(connectedText(t, 'de', [], 'me')).toBe('Nichts verbunden');
    expect(
      connectedText(
        t,
        'de',
        [
          { id: 'intervals-icu:me' },
          { id: 'google-calendar:me', tokenUntil: '2026-12-31T10:00' },
          { id: 'ical:other' },
          { id: 'open-meteo' },
        ],
        'me',
      ),
    ).toBe('Google Kalender und Wetter');
  });
});
