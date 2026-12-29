import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import type { YearGoal } from '../core/index.ts';
import { ACTIVITY, CATEGORY } from './band.ts';
import {
  collectName,
  collectSo,
  numberExercises,
  typedAmount,
  yearActivities,
  yearFilter,
  yearFits,
} from './collect.ts';
import de from './i18n/de.json';
import en from './i18n/en.json';

const i18n = i18next.createInstance();
beforeAll(() =>
  i18n.init({
    lng: 'de',
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);
const year = (over: Partial<YearGoal>): YearGoal => ({
  id: 'y',
  kind: 'year',
  year: 2027,
  unit: 'km',
  target: 1500,
  ...over,
});

describe('goals that add up, in words', () => {
  it('names them', () => {
    const [d, e] = [i18n.getFixedT('de'), i18n.getFixedT('en')];
    const ride = year(yearFilter(`${ACTIVITY}cycling`));
    expect(collectName(d, 'de', ride)).toBe('1.500 km Radfahren');
    expect(collectName(e, 'en', ride)).toBe('1,500 km Cycling');
    expect(collectSo(d, 'de', ride, 340.5)).toBe('340,5 von 1.500 km');
    expect(collectName(d, 'de', year({ unit: 'days', target: 100 }))).toBe('100 aktive Tage');
    const hikes = year({ unit: 'sessions', target: 12, ...yearFilter(`${ACTIVITY}hiking`) });
    expect(collectName(d, 'de', hikes)).toBe('12-mal Wandern');
    expect(
      collectName(d, 'de', { id: 'n', kind: 'number', exerciseId: 'push-up', target: 1000, since: '2026-11-18' }),
    ).toMatch(/^1\.000 × Liegestütz/);
  });

  it('reads amounts the way they are shown', () => {
    expect(['1500', ' 1.500 ', '1,500', '1 500', '10.000'].map(typedAmount)).toEqual([1500, 1500, 1500, 1500, 10000]);
    for (const s of ['', '1.5', '12,50', '-3', 'viel', '1.500.00']) expect(typedAmount(s)).toBeNaN();
  });

  it('counts easy rides as rides and long hikes as hikes, and asks for each once', () => {
    expect(yearFilter(`${ACTIVITY}cycling`).activityTypeIds).toEqual(['cycling', 'cycling-easy']);
    expect(yearFilter(`${ACTIVITY}hiking`).activityTypeIds).toEqual(['hiking', 'day-hike', 'trekking']);
    expect(yearFilter(`${CATEGORY}strength`)).toEqual({ categories: ['strength'] });
    const ids = yearActivities('sessions').map((a) => a.id);
    expect(ids).toContain('hiking');
    expect(ids).not.toContain('day-hike');
  });

  it('offers kilometres only where there are some, and only exercises with repetitions', () => {
    expect(yearFits('km', `${CATEGORY}cycling`)).toBe(true);
    expect(yearFits('km', `${CATEGORY}strength`)).toBe(false);
    expect(yearFits('km', '')).toBe(false);
    expect(yearFits('days', '')).toBe(true);
    expect(yearActivities('km').map((a) => a.id)).not.toContain('yoga');
    const list = numberExercises();
    expect(list.map((e) => e.id)).toContain('push-up');
    expect(list.every((e) => !e.hold && !e.variantOf && !e.equipment.includes('pool'))).toBe(true);
  });
});
