import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CollectGoal } from '../core/index.ts';
import de from './i18n/de.json';
import { paceText, weekText } from './paceText.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({ lng: 'de', resources: { de: { translation: de } }, interpolation: { escapeValue: false } }),
);
const km: CollectGoal = { id: 'n', kind: 'year', year: 2027, unit: 'km', target: 300 };
const days: CollectGoal = { ...km, unit: 'days', target: 20 };
const now = (over: object) => weekText(i18n.t, 'de', { kind: 'number', goal: km, done: 40, week: 0, ...over });

describe('what an amount means for a week, in words (#347)', () => {
  it('tells kilometres by week and a rare session by month', () => {
    expect(paceText(i18n.t, 'de', km, { left: 300, perWeek: 5.77, lately: 2.5 })).toEqual({
      need: 'Das sind etwa 6 km in der Woche.',
      lately: 'Zuletzt waren es bei dir etwa 2,5 km in der Woche.',
    });
    expect(paceText(i18n.t, 'de', days, { left: 20, perWeek: 0.4, lately: 0 }).need).toBe(
      'Das sind etwa 2 aktive Tage im Monat.',
    );
  });

  it('says what the week brought and never that it is late', () => {
    expect(now({ perWeek: 6 })).toBe('Etwa 6 km in der Woche reichen.');
    expect(now({ perWeek: 6, week: 4 })).toBe('Diese Woche 4 km. Etwa 6 km in der Woche reichen.');
    expect(now({ perWeek: 6, week: 8 })).toBe('Diese Woche 8 km, das reicht.');
    expect([now({}), now({ perWeek: 6, done: 300 })]).toEqual(['', '']);
  });
});
