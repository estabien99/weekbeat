import { describe, expect, it } from 'vitest';
import { TAPER_WEEKS } from '../core/model/bigGoal.ts';
import { adultWeeklyTarget, doseFor, startSets, matchesSuggestion, screeningQuestions } from '../core/knowledge.ts';
import { EXERCISE_CATEGORIES, MUSCLE_GROUPS } from '../core/model/types.ts';
import { validateRows } from '../core/model/validate.ts';
import { activityCatalogue, knowledgeRules } from './index.ts';

const PARTS = [
  'intensity',
  'weekly-targets',
  'impact',
  'complement',
  'deload',
  'recovery',
  'principle',
  'strengthening',
  'support',
  'focus',
  'screening',
  'dose',
  'stretch',
  'weather',
  'long-session',
  'start',
  'start-sets',
  'taper',
  'hard-sessions',
  'intervals',
  'rounds',
  'walk-run',
  'sick',
];
const today = Date.now();
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

// Platform vocabularies, verified 22.11.2026 against the sources listed in knowledge/SOURCES.md
// (`stairs` and `floorClimbing` on 01.12.2026, #107; the kinds of #213 on 26.12.2026, of #280 on
// 29.12.2026).
const HEALTH_KIT = new Set([
  'cycling',
  'functionalStrengthTraining',
  'traditionalStrengthTraining',
  'highIntensityIntervalTraining',
  'yoga',
  'pilates',
  'flexibility',
  'running',
  'walking',
  'hiking',
  'swimming',
  'mixedCardio',
  'climbing',
  'stairs',
  'other',
  'badminton',
  'basketball',
  'boxing',
  'cardioDance',
  'crossCountrySkiing',
  'crossTraining',
  'downhillSkiing',
  'elliptical',
  'handball',
  'jumpRope',
  'kickboxing',
  'martialArts',
  'paddleSports',
  'rowing',
  'skatingSports',
  'snowSports',
  'snowboarding',
  'soccer',
  'socialDance',
  'squash',
  'stepTraining',
  'surfingSports',
  'tableTennis',
  'taiChi',
  'tennis',
  'volleyball',
  'archery',
  'baseball',
  'curling',
  'discSports',
  'equestrianSports',
  'fencing',
  'golf',
  'gymnastics',
  'handCycling',
  'hockey',
  'pickleball',
  'rugby',
  'sailing',
  'underwaterDiving',
  'waterFitness',
  'waterPolo',
  'wheelchairWalkPace',
  'wrestling',
]);
const FIT_SPORT = new Set([
  'generic',
  'running',
  'cycling',
  'fitnessEquipment',
  'swimming',
  'training',
  'walking',
  'hiking',
  'hiit',
  'floorClimbing',
  'rockClimbing',
  'rowing',
  'alpineSkiing',
  'basketball',
  'boxing',
  'crossCountrySkiing',
  'dance',
  'iceSkating',
  'inlineSkating',
  'jumpRope',
  'kayaking',
  'mixedMartialArts',
  'racket',
  'snowboarding',
  'snowshoeing',
  'soccer',
  'standUpPaddleboarding',
  'surfing',
  'teamSport',
  'tennis',
  'volleyball',
  'archery',
  'baseball',
  'discGolf',
  'diving',
  'golf',
  'hockey',
  'horsebackRiding',
  'kitesurfing',
  'rugby',
  'sailing',
  'waterSport',
  'wheelchairPushWalk',
  'windsurfing',
  'winterSport',
]);
const FIT_SUB = new Set([
  'generic',
  'treadmill',
  'trail',
  'spin',
  'indoorCycling',
  'mountain',
  'lapSwimming',
  'openWater',
  'flexibilityTraining',
  'strengthTraining',
  'cardioTraining',
  'yoga',
  'pilates',
  'hiit',
  'bouldering',
  'amrap',
  'badminton',
  'elliptical',
  'emom',
  'expedition',
  'indoorClimbing',
  'indoorRowing',
  'squash',
  'tabata',
  'tableTennis',
  'adventureRace',
  'eBikeFitness',
  'field',
  'handCycling',
  'ice',
  'padel',
  'pickleball',
  'speedWalking',
  'ultimate',
]);

describe('knowledge rules', () => {
  it('have unique ids', () => {
    const ids = knowledgeRules.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(knowledgeRules.map((r) => [r.id, r] as const))('rule %s is sourced, quoted and reviewed', (_id, r) => {
    expect(PARTS).toContain(r.part);
    expect(r.source.url).toMatch(/^https:\/\//);
    expect(r.source.title.length).toBeGreaterThan(0);
    expect(r.quote.length).toBeGreaterThan(20);
    expect(['low', 'medium', 'high']).toContain(r.confidence);
    expect(r.lastReviewed).toMatch(isoDate);
    expect(new Date(r.lastReviewed).getTime()).toBeLessThanOrEqual(today);
    expect(r.summary.de.length).toBeGreaterThan(0);
    expect(r.summary.en.length).toBeGreaterThan(0);
  });

  it('have exactly one intensity rule with ordered thresholds', () => {
    const rules = knowledgeRules.filter((r) => r.part === 'intensity');
    expect(rules).toHaveLength(1);
    const d = rules[0]!.data as { lightFromMet: number; moderateFromMet: number; vigorousFromMet: number };
    expect(d.lightFromMet).toBeLessThan(d.moderateFromMet);
    expect(d.moderateFromMet).toBeLessThan(d.vigorousFromMet);
  });

  it('weekly targets do not overlap in age', () => {
    const ranges = knowledgeRules.flatMap((r) =>
      r.part === 'weekly-targets' ? [[r.data.ageFrom, r.data.ageTo ?? 200]] : [],
    );
    for (const [i, a] of ranges.entries()) {
      for (const b of ranges.slice(i + 1)) expect(a[1]! < b[0]! || b[1]! < a[0]!).toBe(true);
    }
  });

  it('have self-check questions for known conditions and for symptoms, in both languages', () => {
    const qs = screeningQuestions(knowledgeRules);
    expect(qs.some((q) => q.kind === 'history')).toBe(true);
    expect(qs.some((q) => q.kind === 'symptom')).toBe(true);
    for (const q of qs) {
      expect(q.question.de).toMatch(/\?$/);
      expect(q.question.en).toMatch(/\?$/);
    }
    expect(knowledgeRules.some((r) => r.id === 'screening-medical-clearance')).toBe(true);
  });
});

describe('rules for a big goal', () => {
  it('exist once each, with steps that make sense', () => {
    const long = knowledgeRules.flatMap((r) => (r.part === 'long-session' ? [r.data] : []));
    const taper = knowledgeRules.flatMap((r) => (r.part === 'taper' ? [r.data] : []));
    expect(long).toHaveLength(1);
    expect(taper).toHaveLength(1);
    expect(long[0]!.maxIncreasePercent).toBeGreaterThan(0);
    for (const id of long[0]!.studiedActivityIds) expect(activityCatalogue.some((a) => a.id === id)).toBe(true);
    const { min, max } = taper[0]!.volumeCutPercent;
    expect(min).toBeLessThanOrEqual(max);
    expect(max).toBeLessThan(100);
    expect(TAPER_WEEKS * 7).toBeLessThanOrEqual(taper[0]!.maxDays);
  });
});

describe('a start for people who are not active yet', () => {
  it('is one rule, below the weekly minimum, with small steps', () => {
    const start = knowledgeRules.flatMap((r) => (r.part === 'start' ? [r.data] : []));
    expect(start).toHaveLength(1);
    expect(start[0]!.weeklyMinutes).toBeLessThan(adultWeeklyTarget(knowledgeRules)!.moderateMinutes!.min);
    expect(start[0]!.stepMinutes * start[0]!.stepSessions).toBeLessThan(start[0]!.weeklyMinutes / 2);
  });
});

describe('sets for somebody who starts strength training', () => {
  it('is one rule, with fewer sets than the usual dose', () => {
    expect(knowledgeRules.filter((r) => r.part === 'start-sets')).toHaveLength(1);
    for (const category of ['strength', 'core'] as const)
      expect(startSets(knowledgeRules)).toBeLessThan(doseFor(category, knowledgeRules)!.sets!.min);
  });
});

describe('impact, complement and deload rules', () => {
  const catalogueIds = new Set(activityCatalogue.map((a) => a.id));
  const categories = new Set(activityCatalogue.map((a) => a.category));

  it('reference only catalogue activities and categories', () => {
    for (const r of knowledgeRules) {
      if (r.part === 'impact') for (const id of r.data.activityIds) expect(catalogueIds).toContain(id);
      if (r.part === 'complement') {
        for (const id of r.data.forActivityIds) expect(catalogueIds).toContain(id);
        for (const c of r.data.suggest.categories ?? []) expect(categories).toContain(c);
        expect(r.data.suggest.categories?.length || r.data.suggest.minImpact).toBeTruthy();
      }
      if (r.part === 'deload') for (const c of r.data.forCategories) expect(categories).toContain(c);
    }
  });

  it('give each activity at most one impact level, and the catalogue matches the rules', () => {
    const byRule = new Map<string, string>();
    for (const r of knowledgeRules)
      if (r.part === 'impact')
        for (const id of r.data.activityIds) {
          expect(byRule.has(id)).toBe(false);
          byRule.set(id, r.data.level);
        }
    for (const a of activityCatalogue) {
      expect(a.impact).toBe(byRule.get(a.id));
      if (a.impact) expect(a.sources?.some((s) => s.url.startsWith('https://pmc.ncbi.nlm.nih.gov/'))).toBe(true);
    }
  });

  it('name catalogue kinds and sports for strength, each only once', () => {
    const named = knowledgeRules.flatMap((r) => (r.part === 'strengthening' ? [r.data] : []));
    const all = named.flatMap((d) => [...(d.categories ?? []), ...(d.activityIds ?? [])]);
    expect(new Set(all).size).toBe(all.length);
    for (const d of named) {
      for (const c of d.categories ?? []) expect(categories).toContain(c);
      for (const id of d.activityIds ?? []) expect(catalogueIds).toContain(id);
    }
    for (const r of knowledgeRules)
      if (r.part === 'support') for (const id of r.data.forActivityIds) expect(catalogueIds).toContain(id);
  });

  it('name each sport once with known muscle groups in focus rules, which stay at low confidence', () => {
    const rules = knowledgeRules.flatMap((r) => (r.part === 'focus' ? [r] : []));
    const ids = rules.flatMap((r) => r.data.forActivityIds);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(catalogueIds).toContain(id);
    for (const r of rules) {
      for (const g of r.data.muscles) expect(MUSCLE_GROUPS).toContain(g);
      expect(r.confidence).toBe('low'); // studied in trained athletes, mostly with heavy weights
    }
  });

  it('have complement suggestions some catalogue activity can meet', () => {
    for (const r of knowledgeRules)
      if (r.part === 'complement')
        expect(activityCatalogue.some((a) => matchesSuggestion(a, r.data.suggest))).toBe(true);
  });

  it('have deload windows that make sense', () => {
    for (const r of knowledgeRules) {
      if (r.part !== 'deload') continue;
      expect(r.data.everyWeeks.min).toBeGreaterThan(0);
      expect(r.data.everyWeeks.min).toBeLessThanOrEqual(r.data.everyWeeks.max);
      expect(r.data.durationDays).toBeGreaterThan(0);
      expect(r.confidence).toBe('low'); // expert consensus only; raise with a review that supports more
    }
  });

  it('give catalogue muscle groups only with a primary source, a review date and medium confidence at most', () => {
    const vocabulary: readonly string[] = MUSCLE_GROUPS;
    for (const a of activityCatalogue) {
      if (!a.muscleGroups) {
        expect(a.muscleGroupsSource, a.id).toBeUndefined();
        continue;
      }
      expect(a.muscleGroups.length, a.id).toBeGreaterThan(0);
      expect(new Set(a.muscleGroups).size, a.id).toBe(a.muscleGroups.length);
      for (const m of a.muscleGroups) expect(vocabulary, a.id).toContain(m);
      const src = a.muscleGroupsSource;
      expect(src, a.id).toBeDefined();
      if (!src) continue;
      expect(src.url, a.id).toMatch(/^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/$/);
      expect(src.title, a.id).toMatch(/doi:10\./);
      expect(src.confidence, a.id).not.toBe('high');
      expect(src.lastReviewed, a.id).toMatch(isoDate);
      expect(new Date(src.lastReviewed).getTime(), a.id).toBeLessThanOrEqual(today);
    }
  });
});

describe('activity catalogue', () => {
  it('passes the import schema (catalogue rows can be stored and exported)', () => {
    expect(validateRows('activityTypes', activityCatalogue)).toBeNull();
  });

  it('has unique ids', () => {
    const ids = activityCatalogue.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(activityCatalogue.map((a) => [a.id, a] as const))('activity %s is sourced and mapped', (_id, a) => {
    expect(a.name.de.length).toBeGreaterThan(0);
    expect(a.name.en.length).toBeGreaterThan(0);
    expect(a.compendium?.code).toMatch(/^\d{5}$/);
    expect(a.compendium?.met).toBe(a.met);
    expect(a.met).toBeGreaterThan(0);
    expect(a.sources?.some((s) => s.url.startsWith('https://pacompendium.com/'))).toBe(true);
    expect(a.sources?.every((s) => s.url.startsWith('https://'))).toBe(true);
    expect(a.lastReviewed).toMatch(isoDate);
    expect(['low', 'medium', 'high']).toContain(a.confidence);
    expect(a.mapping.healthConnect).toMatch(/^EXERCISE_TYPE_[A-Z_]+$/);
    expect(HEALTH_KIT.has(a.mapping.healthKit!)).toBe(true);
    expect(FIT_SPORT.has(a.mapping.fit!.sport)).toBe(true);
    expect(FIT_SUB.has(a.mapping.fit!.subSport)).toBe(true);
    if (a.confidence !== 'high') expect(a.mappingNote ?? '').not.toBe('');
  });
});

describe('dose rules', () => {
  const doses = knowledgeRules.flatMap((r) => (r.part === 'dose' ? [r] : []));

  it('name exercise categories and ordered, positive ranges', () => {
    expect(doses.length).toBeGreaterThan(0);
    for (const r of doses) {
      expect(r.data.forCategories.length).toBeGreaterThan(0);
      for (const c of r.data.forCategories) expect(EXERCISE_CATEGORIES).toContain(c);
      expect(r.data.sets ?? r.data.repsInReserve).toBeDefined();
      for (const range of [r.data.sets, r.data.repsInReserve]) {
        if (!range) continue;
        expect(range.min).toBeGreaterThan(0);
        expect(range.min).toBeLessThanOrEqual(range.max);
      }
    }
  });

  it('leave stretches to the stretch rules', () => {
    for (const r of doses) expect(r.data.forCategories).not.toContain('mobility');
  });

  it('give each category at most one value per field', () => {
    for (const field of ['sets', 'repsInReserve'] as const) {
      for (const c of EXERCISE_CATEGORIES) {
        expect(doses.filter((r) => r.data[field] && r.data.forCategories.includes(c)).length).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('stretch rules', () => {
  const stretches = knowledgeRules.flatMap((r) => (r.part === 'stretch' ? [r] : []));

  it('name exercise categories and ordered, positive ranges', () => {
    expect(stretches.length).toBeGreaterThan(0);
    for (const r of stretches) {
      expect(r.data.forCategories.length).toBeGreaterThan(0);
      for (const c of r.data.forCategories) expect(EXERCISE_CATEGORIES).toContain(c);
      expect(r.data.holdSeconds.min).toBeGreaterThan(0);
      expect(r.data.holdSeconds.min).toBeLessThanOrEqual(r.data.holdSeconds.max);
      expect(r.data.sets.min).toBeGreaterThan(0);
      if (r.data.sets.max !== undefined) expect(r.data.sets.min).toBeLessThanOrEqual(r.data.sets.max);
      if (r.data.maxSecondsBeforeMaximalEffort !== undefined)
        expect(r.data.maxSecondsBeforeMaximalEffort).toBeGreaterThan(0);
    }
  });

  it('have one rule per purpose and category', () => {
    for (const purpose of ['flexibility', 'warm-up'] as const) {
      for (const c of EXERCISE_CATEGORIES) {
        expect(
          stretches.filter((r) => r.data.purpose === purpose && r.data.forCategories.includes(c)).length,
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keep warm-up holds within the limit before maximal efforts', () => {
    for (const r of stretches)
      if (r.data.maxSecondsBeforeMaximalEffort !== undefined)
        expect(r.data.holdSeconds.max).toBeLessThanOrEqual(r.data.maxSecondsBeforeMaximalEffort);
  });
});
